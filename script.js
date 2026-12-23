// script.js - Domino Master 9.3
const API_URL = 'api/';
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const RAYAS_POR_PUNTOS = { 0: 3, 50: 2, 100: 1 };
const PUNTOS_VICTORIA = 100;
const JUEGOS_POR_TIPO = { 4: 3, 5: 5, 6: 3, 7: 8 };
const JUEGOS_RONDA6_COMPLETA = [
    { a: [0,3], b: [2,4], resting: [1,5] },
    { a: [0,1], b: [5,4], resting: [2,3] },
    { a: [0,5], b: [2,3], resting: [1,4] },
    { a: [2,5], b: [1,4], resting: [0,3] },
    { a: [1,3], b: [0,4], resting: [2,5] },
    { a: [5,3], b: [0,2], resting: [1,4] },
    { a: [5,1], b: [3,4], resting: [0,2] },
    { a: [0,3], b: [2,1], resting: [4,5], especial: true }
];

// Variables globales
let players = [];
let db = [];
let active = {};
let scoresA = [], scoresB = [];
let editingId = null;
let myChart = null;
let myEvolutionChart = null;
let handPlayerId = null;
let pendingNewPairs = null;
let currentPartidaId = null;
let parejasData = null;
let topActual = 'rayas_totales';

// Variables de sesión
let usuarioActual = null;
let grupoActual = null;
let jugadorActual = null;
let grupoEnEdicion = null;
let esAdmin = false;
let modalUsuarios = null;

// Variables para puntos parciales
let lastPuntosEnviados = { a: 0, b: 0 };
let timeoutGuardar = null;

// Variables para perfil
let modoEdicionPerfil = false;
let datosPerfilOriginal = {};

// Variables para selectores anuales
let anioRankingActual = 'global';
let anioParejasActual = 'global';

// ============================================
// FUNCIONES UTILITARIAS
// ============================================

function showMessage(type, text, timeout = 3000) {
    const errorEl = document.getElementById('global-error');
    const successEl = document.getElementById('global-success');
    errorEl.style.display = 'none';
    successEl.style.display = 'none';
    
    if (type === 'error') {
        errorEl.style.display = 'block';
        errorEl.textContent = '❌ ' + text;
        setTimeout(() => errorEl.style.display = 'none', timeout);
    } else if (type === 'info') {
        let infoEl = document.getElementById('global-info');
        if (!infoEl) {
            infoEl = document.createElement('div');
            infoEl.id = 'global-info';
            infoEl.className = 'info-message';
            document.body.appendChild(infoEl);
        }
        infoEl.style.display = 'block';
        infoEl.textContent = 'ℹ️ ' + text;
        setTimeout(() => infoEl.style.display = 'none', timeout);
    } else {
        successEl.style.display = 'block';
        successEl.textContent = '✅ ' + text;
        setTimeout(() => successEl.style.display = 'none', timeout);
    }
}

function showLoading(show = true) {
    const overlay = document.getElementById('loading-overlay');
    if (overlay) overlay.style.display = show ? 'flex' : 'none';
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str).replace(/[&<>"']/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        if (m === '"') return '&quot;';
        if (m === "'") return '&#39;';
        return m;
    });
}

async function apiRequest(endpoint, method = 'GET', data = null) {
    const options = { method, headers: { 'Content-Type': 'application/json' }, credentials: 'include' };
    if (data) options.body = JSON.stringify(data);
    try {
        const res = await fetch(API_URL + endpoint, options);
        const text = await res.text();
        try { return JSON.parse(text); } 
        catch { throw new Error('Respuesta inválida del servidor'); }
    } catch (error) {
        console.error('API Error:', error);
        throw error;
    }
}

function convertirImagenABase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// ============================================
// AUTENTICACIÓN
// ============================================

async function iniciarSesion() {
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    
    if (!username || !password) { showMessage('error', 'Ingresa usuario y contraseña'); return; }
    
    showLoading(true);
    try {
        const res = await apiRequest('login.php', 'POST', { username, password });
        if (res.success) {
            usuarioActual = res.usuario;
            grupoActual = res.usuario.grupo;
            jugadorActual = res.usuario.jugador;
            esAdmin = res.usuario.rol === 'admin';

            if (res.usuario.debe_cambiar_password) {
                mostrarPantallaCambioObligatorio();
                showMessage('info', 'Debes cambiar tu contraseña antes de continuar');
                return;
            }

            actualizarCabeceraGrupo();
            aplicarPermisosPorRol();
            
            await loadPlayers();
            await loadHistory();
            await renderRanking();
            await renderStats();
            await loadParejasStats();
            
            createSelectors();
            
            document.getElementById('screen-login').style.display = 'none';
            document.getElementById('screen-registro-grupo').style.display = 'none';
            document.getElementById('screen-setup').style.display = 'block';
            
            showMessage('success', `Bienvenido ${usuarioActual.jugador.nombre}`);
        } else {
            showMessage('error', res.error || 'Usuario o contraseña incorrectos');
        }
    } catch (error) {
        showMessage('error', 'Error de conexión con el servidor');
    } finally {
        showLoading(false);
    }
}

function actualizarCabeceraGrupo() {
    if (grupoActual) {
        const logoDiv = document.getElementById('grupo-logo');
        const nombreSpan = document.getElementById('grupo-nombre');
        if (nombreSpan) nombreSpan.textContent = grupoActual.nombre;
        if (logoDiv) {
            if (grupoActual.logo && grupoActual.logo !== '') {
                logoDiv.innerHTML = `<img src="${grupoActual.logo}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
            } else {
                logoDiv.innerHTML = '🁠';
            }
        }
    }
}

function aplicarPermisosPorRol() {
    const esAdministrador = (usuarioActual && usuarioActual.rol === 'admin');
    const adminOnlyElements = [
        'tab-edit', 'tab-sett', 'tab-grupo',
        'btn-nuevo-jugador', 'btn-recalcular-estadisticas',
        'btn-reset-history', 'btn-export-ranking',
        'btn-export-history', 'btn-export-parejas', 'btn-limpiar-partidas'
    ];

    const btnFinalizarDia = document.getElementById('btn-finalizar-dia');
    if (btnFinalizarDia) btnFinalizarDia.style.display = esAdministrador ? 'flex' : 'none';

    const tabPerfil = document.getElementById('tab-perfil');
    if (tabPerfil) tabPerfil.style.display = 'flex';

    if (esAdministrador) {
        adminOnlyElements.forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.style.display = 'flex'; el.disabled = false; }
        });
    } else {
        adminOnlyElements.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });
        const currentTab = document.querySelector('.tab-content[style="display: block"]')?.id;
        if (currentTab === 'view-edit' || currentTab === 'view-sett' || currentTab === 'view-grupo') {
            showTab('play');
        }
    }
}

async function cerrarSesion() {
    if (!confirm('¿Estás seguro de que deseas cerrar sesión?')) return;
    try {
        await apiRequest('logout.php', 'POST');
        usuarioActual = null; grupoActual = null; jugadorActual = null; esAdmin = false;
        document.getElementById('screen-setup').style.display = 'none';
        document.getElementById('screen-game').style.display = 'none';
        document.getElementById('screen-login').style.display = 'block';
        document.getElementById('login-username').value = '';
        document.getElementById('login-password').value = '';
        showMessage('success', 'Sesión cerrada');
    } catch (error) { showMessage('error', 'Error al cerrar sesión'); }
}

function mostrarRegistroGrupo() {
    document.getElementById('screen-login').style.display = 'none';
    document.getElementById('screen-registro-grupo').style.display = 'block';
}

function volverALogin() {
    document.getElementById('screen-registro-grupo').style.display = 'none';
    document.getElementById('screen-recuperar').style.display = 'none';
    document.getElementById('screen-login').style.display = 'block';
}

async function registrarNuevoGrupo() {
    const nombre = document.getElementById('registro-grupo-nombre').value.trim();
    const adminNombre = document.getElementById('registro-admin-nombre').value.trim();
    const username = document.getElementById('registro-username').value.trim();
    const password = document.getElementById('registro-password').value;
    
    if (!nombre || !adminNombre || !username || password.length < 4) {
        showMessage('error', 'Completa todos los campos correctamente');
        return;
    }
    
    showLoading(true);
    try {
        let logoUrl = '';
        const logoInput = document.getElementById('registro-logo-input');
        if (logoInput.files && logoInput.files[0]) logoUrl = await convertirImagenABase64(logoInput.files[0]);
        
        const res = await apiRequest('crear_grupo.php', 'POST', {
            nombre, descripcion: document.getElementById('registro-grupo-desc').value,
            logo_url: logoUrl, admin_nombre: adminNombre,
            admin_email: document.getElementById('registro-admin-email').value,
            username, password
        });
        
        if (res.success) {
            showMessage('success', 'Grupo creado exitosamente');
            volverALogin();
        } else showMessage('error', res.error || 'Error al crear grupo');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

// ============================================
// RECUPERACIÓN DE CONTRASEÑA
// ============================================

function mostrarRecuperarPassword() {
    document.getElementById('screen-login').style.display = 'none';
    document.getElementById('screen-registro-grupo').style.display = 'none';
    document.getElementById('screen-recuperar').style.display = 'block';
    document.getElementById('recuperar-email').value = '';
    document.getElementById('recuperar-message').textContent = '';
}

function volverALoginDesdeRecuperar() {
    document.getElementById('screen-recuperar').style.display = 'none';
    document.getElementById('screen-login').style.display = 'block';
}

async function solicitarRecuperacion() {
    const email = document.getElementById('recuperar-email').value.trim().toLowerCase();
    const msg = document.getElementById('recuperar-message');
    msg.style.color = 'var(--gray)';
    msg.textContent = 'Procesando...';

    if (!email || !email.includes('@')) {
        msg.style.color = 'var(--danger)';
        msg.textContent = '❌ Ingresa un email válido.';
        return;
    }

    showLoading(true);
    try {
        await apiRequest('recuperar_password.php', 'POST', { email });
        msg.style.color = 'var(--success)';
        msg.textContent = '✅ Si el email está registrado, recibirás un correo con tu usuario y una contraseña temporal. Revisa también la carpeta de spam.';
        document.getElementById('recuperar-email').value = '';
    } catch (error) {
        msg.style.color = 'var(--danger)';
        msg.textContent = '❌ Error de conexión. Intenta más tarde.';
    } finally {
        showLoading(false);
    }
}

function mostrarPantallaCambioObligatorio() {
    document.getElementById('screen-login').style.display = 'none';
    document.getElementById('screen-setup').style.display = 'none';
    document.getElementById('screen-cambiar-password-obligatorio').style.display = 'block';
}

async function guardarPasswordObligatorio() {
    const nueva = document.getElementById('oblig-new-pass').value;
    const confirm = document.getElementById('oblig-confirm-pass').value;
    const msg = document.getElementById('oblig-password-message');

    if (nueva.length < 4) {
        msg.style.color = 'var(--danger)';
        msg.textContent = '❌ Mínimo 4 caracteres.';
        return;
    }
    if (nueva !== confirm) {
        msg.style.color = 'var(--danger)';
        msg.textContent = '❌ Las contraseñas no coinciden.';
        return;
    }

    showLoading(true);
    try {
        const res = await apiRequest('cambiar_password.php', 'POST', {
            usuario_id: usuarioActual.id,
            nueva_password: nueva
        });

        if (res.success) {
            usuarioActual.debe_cambiar_password = false;
            document.getElementById('screen-cambiar-password-obligatorio').style.display = 'none';
            document.getElementById('screen-setup').style.display = 'block';

            await loadPlayers();
            await loadHistory();
            await renderRanking();
            await renderStats();
            await loadParejasStats();
            createSelectors();

            showMessage('success', 'Contraseña actualizada. ¡Bienvenido!');
        } else {
            msg.style.color = 'var(--danger)';
            msg.textContent = '❌ ' + (res.error || 'Error al cambiar contraseña.');
        }
    } catch (e) {
        msg.style.color = 'var(--danger)';
        msg.textContent = '❌ Error de conexión.';
    } finally {
        showLoading(false);
    }
}

// ============================================
// ADMIN GRUPO (ahora en tab)
// ============================================

function cargarDatosGrupo() {
    if (!grupoActual) return;
    document.getElementById('grupo-nombre-input').value = grupoActual.nombre || '';
    document.getElementById('grupo-desc-input').value = grupoActual.descripcion || '';
    document.getElementById('grupo-lid-input').value = grupoActual.lid_group_wa || '';

    const logoPreview = document.getElementById('grupo-logo-preview');
    if (grupoActual.logo) {
        logoPreview.innerHTML = `<img src="${grupoActual.logo}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
    } else {
        logoPreview.innerHTML = '🁠';
    }

    document.getElementById('grupo-message').textContent = '';
}

async function guardarCambiosGrupo() {
    const nuevoNombre = document.getElementById('grupo-nombre-input').value.trim();
    const nuevaDesc = document.getElementById('grupo-desc-input').value.trim();
    const nuevoLid = document.getElementById('grupo-lid-input').value.trim();
    const msgDiv = document.getElementById('grupo-message');

    if (!nuevoNombre) {
        msgDiv.style.color = 'var(--danger)';
        msgDiv.textContent = '❌ El nombre del grupo es requerido';
        return;
    }

    let logoUrl = grupoActual.logo || '';
    const logoInput = document.getElementById('grupo-logo-input');
    if (logoInput.files && logoInput.files[0]) {
        logoUrl = await convertirImagenABase64(logoInput.files[0]);
    }

    showLoading(true);
    try {
        const res = await apiRequest('actualizar_grupo.php', 'POST', {
            id: grupoActual.id,
            nombre: nuevoNombre,
            descripcion: nuevaDesc,
            logo_url: logoUrl,
            lid_group_wa: nuevoLid
        });

        if (res.success) {
            grupoActual.nombre = nuevoNombre;
            grupoActual.descripcion = nuevaDesc;
            grupoActual.logo = logoUrl;
            grupoActual.lid_group_wa = nuevoLid;

            actualizarCabeceraGrupo();
            msgDiv.style.color = 'var(--success)';
            msgDiv.textContent = '✅ Grupo actualizado correctamente';
            setTimeout(() => { msgDiv.textContent = ''; }, 3000);
        } else {
            msgDiv.style.color = 'var(--danger)';
            msgDiv.textContent = '❌ ' + (res.error || 'Error al actualizar');
        }
    } catch (error) {
        msgDiv.style.color = 'var(--danger)';
        msgDiv.textContent = '❌ Error de conexión';
    } finally {
        showLoading(false);
    }
}

async function eliminarGrupo() {
    if (!confirm('¿Eliminar este grupo? Se perderán TODOS los datos.')) return;
    if (!confirm('⚠️ CONFIRMACIÓN FINAL: ¿Estás seguro?')) return;
    showLoading(true);
    try {
        const res = await apiRequest('eliminar_grupo.php', 'POST', { id: grupoActual.id });
        if (res.success) {
            showMessage('success', 'Grupo eliminado');
            cerrarSesion();
        } else {
            showMessage('error', res.error || 'Error al eliminar grupo');
        }
    } catch (error) {
        showMessage('error', 'Error de conexión');
    } finally {
        showLoading(false);
    }
}

document.getElementById('grupo-logo-input').onchange = function(e) {
    const file = e.target.files[0];
    if (file && file.type.match('image.*')) {
        const reader = new FileReader();
        reader.onload = function(ev) {
            document.getElementById('grupo-logo-preview').innerHTML = `<img src="${ev.target.result}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
        };
        reader.readAsDataURL(file);
    }
};

document.getElementById('registro-logo-input').onchange = function(e) {
    const file = e.target.files[0];
    if (file && file.type.match('image.*')) {
        const reader = new FileReader();
        reader.onload = function(ev) {
            document.getElementById('registro-logo-preview').innerHTML = `<img src="${ev.target.result}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
        };
        reader.readAsDataURL(file);
    }
};

// ============================================
// ADMIN USUARIOS
// ============================================

async function abrirAdminUsuarios() {
    if (!grupoActual) return;
    showLoading(true);
    try {
        const res = await apiRequest('admin_usuarios.php');
        console.log('admin_usuarios GET:', res);
        if (res.success) mostrarModalUsuarios(res);
        else showMessage('error', res.error || 'Error al cargar usuarios');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

function mostrarModalUsuarios(data) {
    if (modalUsuarios) modalUsuarios.remove();
    const modal = document.createElement('div');
    modal.className = 'overlay';
    modal.style.display = 'flex';
    modal.innerHTML = `
        <div class="overlay-container">
            <div class="card">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                    <h3 style="color:var(--gold); margin:0; font-size:13px;">👥 Usuarios</h3>
                    <button onclick="this.closest('.overlay').remove()" style="background:#444; color:#fff; border:none; border-radius:20px; padding:4px 10px; cursor:pointer;">✖ Cerrar</button>
                </div>
                <div style="margin-bottom: 12px;">
                    <h4 style="font-size:11px;">➕ Crear Nuevo Usuario</h4>
                    <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                        <select id="nuevo-usuario-jugador" style="flex:2; min-width: 90px; font-size:10px; padding:6px;">
                            <option value="">Seleccionar jugador</option>
                            ${data.jugadores_disponibles.map(j => `<option value="${j.id}">${escapeHtml(j.nombre)}</option>`).join('')}
                        </select>
                        <input type="text" id="nuevo-usuario-username" placeholder="Usuario" style="flex:2; min-width: 90px; font-size:10px; padding:6px;">
                        <input type="password" id="nuevo-usuario-password" placeholder="Contraseña" style="flex:2; min-width: 90px; font-size:10px; padding:6px;">
                        <select id="nuevo-usuario-rol" style="flex:1; min-width: 65px; font-size:10px; padding:6px;">
                            <option value="user">Usuario</option>
                            <option value="admin">Admin</option>
                        </select>
                        <button onclick="crearUsuario()" style="background:var(--success); color:#000; padding:6px 10px; border-radius:6px; font-size:10px;">Crear</button>
                    </div>
                </div>
                <div style="border-top: 1px solid #333; padding-top: 10px;">
                    <h4 style="font-size:11px;">📋 Usuarios Existentes</h4>
                    <div style="max-height: 300px; overflow-y: auto;">
                        ${data.usuarios.map(u => `
                            <div class="player-item" style="cursor: default; margin-bottom: 5px; padding: 6px;">
                                <div style="width: 32px; height: 32px; border-radius: 50%; overflow: hidden; flex-shrink: 0;">
                                    <img src="${u.jugador_avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${u.username}`}" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">
                                </div>
                                <div class="player-info">
                                    <div class="player-name" style="font-size:11px;">${escapeHtml(u.username)}</div>
                                    <div style="font-size: 8px; color: var(--gray);">
                                        ${escapeHtml(u.jugador_nombre)} · ${u.rol === 'admin' ? '👑 Admin' : '👤 User'}
                                        ${!u.activo ? ' · <span style="color:var(--danger);">INACTIVO</span>' : ''}
                                    </div>
                                </div>
                                <div style="display: flex; gap: 3px;">
                                    <button onclick="cambiarPasswordUsuario(${Number(u.id)})" style="background:var(--primary); color:#fff; padding:3px 6px; border-radius:5px; font-size:9px;">🔑</button>
                                    ${u.rol === 'admin' ? 
                                        `<button onclick="cambiarRolUsuario(${Number(u.id)}, 'user')" style="background:var(--warning); color:#000; padding:3px 6px; border-radius:5px; font-size:9px;">👤</button>` :
                                        `<button onclick="cambiarRolUsuario(${Number(u.id)}, 'admin')" style="background:var(--warning); color:#000; padding:3px 6px; border-radius:5px; font-size:9px;">👑</button>`
                                    }
                                    ${u.activo ? `<button onclick="eliminarUsuario(${Number(u.id)})" style="background:var(--danger); color:#fff; padding:3px 6px; border-radius:5px; font-size:9px;">🗑️</button>` : ''}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
    modalUsuarios = modal;
}

async function crearUsuario() {
    const jugadorId = document.getElementById('nuevo-usuario-jugador').value;
    const username = document.getElementById('nuevo-usuario-username').value.trim();
    const password = document.getElementById('nuevo-usuario-password').value;
    const rol = document.getElementById('nuevo-usuario-rol').value;
    if (!jugadorId || !username || password.length < 4) { showMessage('error', 'Completa los campos correctamente'); return; }
    showLoading(true);
    try {
        const res = await apiRequest('admin_usuarios.php', 'POST', { accion: 'crear', jugador_id: parseInt(jugadorId), username, password, rol });
        if (res.success) { showMessage('success', 'Usuario creado'); if (modalUsuarios) modalUsuarios.remove(); abrirAdminUsuarios(); }
        else showMessage('error', res.error || 'Error al crear usuario');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

async function cambiarPasswordUsuario(usuarioId) {
    const nuevaPassword = prompt('Ingresa la nueva contraseña (mínimo 4 caracteres):');
    if (!nuevaPassword || nuevaPassword.length < 4) { showMessage('error', 'Inválida'); return; }
    showLoading(true);
    try {
        const res = await apiRequest('admin_usuarios.php', 'POST', { accion: 'cambiar_password', usuario_id: Number(usuarioId), nueva_password: nuevaPassword });
        if (res.success) { showMessage('success', res.message || 'Contraseña cambiada'); if (modalUsuarios) modalUsuarios.remove(); abrirAdminUsuarios(); }
        else showMessage('error', res.error || 'Error');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

async function cambiarRolUsuario(usuarioId, nuevoRol) {
    if (!confirm(`¿Cambiar el rol a ${nuevoRol === 'admin' ? 'Administrador' : 'Usuario'}?`)) return;
    showLoading(true);
    try {
        const res = await apiRequest('admin_usuarios.php', 'POST', { accion: 'cambiar_rol', usuario_id: Number(usuarioId), rol: nuevoRol });
        if (res.success) { showMessage('success', 'Rol actualizado'); if (modalUsuarios) modalUsuarios.remove(); abrirAdminUsuarios(); }
        else showMessage('error', res.error || 'Error');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

async function eliminarUsuario(usuarioId) {
    if (!confirm('¿Desactivar este usuario?')) return;
    showLoading(true);
    try {
        const res = await apiRequest('admin_usuarios.php', 'DELETE', { usuario_id: Number(usuarioId) });
        if (res.success) { showMessage('success', 'Usuario desactivado'); if (modalUsuarios) modalUsuarios.remove(); abrirAdminUsuarios(); }
        else showMessage('error', res.error || 'Error');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

// ============================================
// API PARTIDAS
// ============================================

async function crearPartidaEnMySQL(tipoRonda, jugadores) {
    showLoading(true);
    try {
        const result = await apiRequest('crear_partida.php', 'POST', { tipo: tipoRonda, jugadores: jugadores.map(j => ({ id: j.id, n: j.n })) });
        if (result.success) return result.partida_id;
        throw new Error(result.error || 'Error al crear partida');
    } catch (error) { showMessage('error', error.message); throw error; }
    finally { showLoading(false); }
}

async function guardarJuegoEnMySQL(juegoData) {
    showLoading(true);
    try {
        const result = await apiRequest('guardar_juego.php', 'POST', juegoData);
        if (!result.success) throw new Error(result.error);
        showMessage('success', `Juego ${juegoData.num_juego} guardado`);
        return result.juego_id;
    } catch (error) { showMessage('error', error.message); throw error; }
    finally { showLoading(false); }
}

async function guardarPuntosParciales() {
    if (!currentPartidaId || !active.currentMatch) return;
    const totalA = scoresA.reduce((a,b)=>a+b,0);
    const totalB = scoresB.reduce((a,b)=>a+b,0);
    if (totalA === lastPuntosEnviados.a && totalB === lastPuntosEnviados.b) return;
    lastPuntosEnviados = { a: totalA, b: totalB };
    
    const equipoAJugadores = active.currentMatch.a.map(i => active.jugadores[i].n);
    const equipoBJugadores = active.currentMatch.b.map(i => active.jugadores[i].n);
    const jugadorManoId = active.handPlayerId || null;
    const ronda = active.tipo === 6 ? (active.numRonda || 1) : 1;
    
    if (timeoutGuardar) clearTimeout(timeoutGuardar);
    timeoutGuardar = setTimeout(async () => {
        try {
            await apiRequest('guardar_puntos_parciales.php', 'POST', {
                partida_id: currentPartidaId, juego_num: active.juegoNum, ronda: ronda,
                equipo_a_puntos: totalA, equipo_b_puntos: totalB,
                equipo_a_jugadores: equipoAJugadores.join(','), equipo_b_jugadores: equipoBJugadores.join(','),
                jugador_mano_id: jugadorManoId
            });
        } catch (error) { console.error('Error guardando puntos parciales:', error); }
    }, 500);
}

async function limpiarPuntosParciales() {
    if (!currentPartidaId) return;
    try { await apiRequest('limpiar_puntos.php', 'POST', { partida_id: currentPartidaId }); } catch(e) {}
}

async function loadPlayers() {
    if (!grupoActual) return;
    try {
        const result = await apiRequest(`get_players.php?grupo_id=${grupoActual.id}`);
        if (result.success) players = result.players;
        renderPlayerList();
        updateOptions();
    } catch (error) { console.error('Error cargando jugadores:', error); }
}

async function loadHistory() {
    if (!grupoActual) return;
    try {
        const result = await apiRequest(`get_history.php?grupo_id=${grupoActual.id}`);
        if (result.success) {
            db = result.history;
            if (document.getElementById('view-hist').style.display !== 'none') renderHistory();
        }
    } catch (error) { console.error('Error cargando historial:', error); }
}

// ============================================
// PERFIL
// ============================================

async function cargarPerfil() {
    const container = document.getElementById('perfil-info');
    if (!jugadorActual || !jugadorActual.id) {
        container.innerHTML = '<div style="text-align:center; color:var(--danger); padding:20px;">Error: No hay información de usuario.</div>';
        return;
    }
    try {
        const res = await apiRequest(`get_players.php?grupo_id=${grupoActual.id}`);
        if (res.success && res.players) {
            const miJugador = res.players.find(p => p.id == jugadorActual.id);
            if (miJugador) { datosPerfilOriginal = { ...miJugador }; renderizarPerfil(miJugador); }
            else container.innerHTML = '<div style="text-align:center; color:var(--danger); padding:20px;">No se encontraron tus datos.</div>';
        }
    } catch (error) { container.innerHTML = '<div style="text-align:center; color:var(--danger); padding:20px;">Error de conexión.</div>'; }
}

function renderizarPerfil(jugador) {
    const container = document.getElementById('perfil-info');
    if (modoEdicionPerfil) {
        container.innerHTML = `
            <div class="perfil-avatar" style="display: flex; flex-direction: column; align-items: center; gap: 8px;">
                <img src="${jugador.img}" id="perfil-avatar-img" style="width: 100px; height: 100px; border-radius: 50%; border: 3px solid var(--gold); object-fit: cover;">
                <button onclick="document.getElementById('perfil-file-input').click()" style="background: var(--primary); border: none; border-radius: 8px; padding: 5px 12px; font-size: 11px; cursor: pointer;">📷 Cambiar foto</button>
            </div>
            <input type="file" id="perfil-file-input" style="display:none" accept="image/*" onchange="cambiarFotoPerfil(this)">
            <div class="perfil-field"><label>📛 Nombre</label><input type="text" id="perfil-nombre" value="${escapeHtml(jugador.name)}"></div>
            <div class="perfil-field"><label>📧 Email</label><input type="email" id="perfil-email" value="${escapeHtml(jugador.email || '')}"></div>
            <div class="perfil-field"><label>📱 Teléfono</label><input type="tel" id="perfil-telefono" value="${escapeHtml(jugador.phone || '')}"></div>
            <div class="perfil-field"><label>🎂 Nacimiento</label><input type="date" id="perfil-bday" value="${jugador.bday || ''}"></div>
            <div class="perfil-password-section">
                <h4>🔐 Cambiar Contraseña</h4>
                <div class="perfil-field"><label>Nueva Contraseña</label><input type="password" id="perfil-new-password" placeholder="Mínimo 4 caracteres"></div>
                <div class="perfil-field"><label>Confirmar Contraseña</label><input type="password" id="perfil-confirm-password" placeholder="Confirmar"></div>
            </div>
            <div class="perfil-buttons">
                <div class="perfil-btn-cancel" onclick="cancelarEdicionPerfil()">Cancelar</div>
                <div class="perfil-btn-save" onclick="guardarPerfil()">💾 Guardar</div>
            </div>
            <div id="perfil-message" class="perfil-message" style="display:none;"></div>
        `;
    } else {
        container.innerHTML = `
            <div class="perfil-avatar" style="display: flex; justify-content: center;">
                <img src="${jugador.img}" style="width: 100px; height: 100px; border-radius: 50%; border: 3px solid var(--gold); object-fit: cover;">
            </div>
            <div class="perfil-field"><label>📛 Nombre</label><input type="text" value="${escapeHtml(jugador.name)}" disabled></div>
            <div class="perfil-field"><label>📧 Email</label><input type="email" value="${escapeHtml(jugador.email || 'No registrado')}" disabled></div>
            <div class="perfil-field"><label>📱 Teléfono</label><input type="tel" value="${escapeHtml(jugador.phone || 'No registrado')}" disabled></div>
            <div class="perfil-field"><label>🎂 Nacimiento</label><input type="text" value="${jugador.bday || 'No registrada'}" disabled></div>
            <div class="perfil-buttons"><div class="perfil-btn-save" onclick="activarEdicionPerfil()">✏️ Editar Perfil</div></div>
        `;
    }
}

function activarEdicionPerfil() { modoEdicionPerfil = true; cargarPerfil(); }
function cancelarEdicionPerfil() { modoEdicionPerfil = false; cargarPerfil(); }

async function cambiarFotoPerfil(input) {
    const file = input.files[0];
    if (!file) return;
    if (file.size > MAX_IMAGE_SIZE) { mostrarMensajePerfil('error', 'Imagen mayor a 5MB'); input.value = ''; return; }
    try {
        const base64 = await convertirImagenABase64(file);
        document.getElementById('perfil-avatar-img').src = base64;
        window.nuevaFotoPerfil = base64;
        mostrarMensajePerfil('success', 'Foto actualizada. Guarda los cambios.');
    } catch (error) { mostrarMensajePerfil('error', 'Error procesando imagen'); }
}

function mostrarMensajePerfil(tipo, texto) {
    const msgDiv = document.getElementById('perfil-message');
    if (msgDiv) {
        msgDiv.className = `perfil-message ${tipo}`;
        msgDiv.textContent = tipo === 'error' ? '❌ ' + texto : '✅ ' + texto;
        msgDiv.style.display = 'block';
        setTimeout(() => { msgDiv.style.display = 'none'; }, 3000);
    }
}

async function guardarPerfil() {
    const nombre = document.getElementById('perfil-nombre')?.value.trim();
    const email = document.getElementById('perfil-email')?.value.trim();
    const telefono = document.getElementById('perfil-telefono')?.value.trim();
    const bday = document.getElementById('perfil-bday')?.value;
    const nuevaPassword = document.getElementById('perfil-new-password')?.value;
    const confirmPassword = document.getElementById('perfil-confirm-password')?.value;
    
    if (!nombre) { mostrarMensajePerfil('error', 'El nombre es requerido'); return; }
    if (nuevaPassword && (nuevaPassword.length < 4 || nuevaPassword !== confirmPassword)) {
        mostrarMensajePerfil('error', 'Contraseña inválida o no coincide'); return;
    }
    
    showLoading(true);
    try {
        const jugadorData = { id: jugadorActual.id, name: nombre, email, phone: telefono, bday, img: window.nuevaFotoPerfil || datosPerfilOriginal.img };
        const resJugador = await apiRequest('save_player.php', 'POST', jugadorData);
        if (!resJugador.success) throw new Error(resJugador.error);
        
        if (nuevaPassword) {
            const resPass = await apiRequest('cambiar_password.php', 'POST', { usuario_id: usuarioActual.id, nueva_password: nuevaPassword });
            if (!resPass.success) throw new Error(resPass.error);
        }
        
        if (window.nuevaFotoPerfil) jugadorActual.img = window.nuevaFotoPerfil;
        jugadorActual.nombre = nombre;
        
        mostrarMensajePerfil('success', 'Perfil actualizado');
        window.nuevaFotoPerfil = null;
        modoEdicionPerfil = false;
        await cargarPerfil();
        await loadPlayers();
    } catch (error) { mostrarMensajePerfil('error', error.message); }
    finally { showLoading(false); }
}

// ============================================
// EDITOR DE JUGADORES
// ============================================

function openEditor(id = null) {
    editingId = id;
    const title = document.querySelector('.editor-title');
    const imgPreview = document.getElementById('edit-img-preview');
    const nameInput = document.getElementById('edit-name');
    const emailInput = document.getElementById('edit-email');
    const phoneInput = document.getElementById('edit-phone');
    const bdayInput = document.getElementById('edit-bday');
    const deleteBtn = document.getElementById('btn-delete-player');
    const imageInfo = document.getElementById('image-info');
    const passSection = document.getElementById('cambiar-password-section');

    if (id) {
        const p = players.find(x => x.id == id);
        if (!p) return;
        title.textContent = '✏️ Editar Jugador';
        imgPreview.src = p.img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.name}`;
        nameInput.value = p.name || '';
        emailInput.value = p.email || '';
        phoneInput.value = p.phone || '';
        bdayInput.value = p.bday || '';
        deleteBtn.style.display = 'block';
        imageInfo.style.display = 'block';
        passSection.style.display = 'block';
        document.getElementById('new-password').value = '';
        document.getElementById('confirm-password').value = '';
    } else {
        title.textContent = '➕ Nuevo Jugador';
        imgPreview.src = 'https://api.dicebear.com/7.x/avataaars/svg?seed=nuevo';
        nameInput.value = ''; emailInput.value = ''; phoneInput.value = ''; bdayInput.value = '';
        deleteBtn.style.display = 'none';
        imageInfo.style.display = 'none';
        passSection.style.display = 'none';
        window.nuevaFotoPerfil = null;
    }
    document.getElementById('editor-overlay').style.display = 'flex';
    document.getElementById('file-input').value = '';
}

function closeEditor() {
    document.getElementById('editor-overlay').style.display = 'none';
    editingId = null;
    window.nuevaFotoPerfil = null;
}

document.getElementById('file-input').onchange = function(e) {
    const file = e.target.files[0];
    if (file && file.type.match('image.*')) {
        if (file.size > MAX_IMAGE_SIZE) { showMessage('error', 'Imagen muy grande'); this.value = ''; return; }
        const reader = new FileReader();
        reader.onload = function(ev) {
            document.getElementById('edit-img-preview').src = ev.target.result;
            window.nuevaFotoPerfil = ev.target.result;
            document.getElementById('image-info').innerHTML = `<span style="color:var(--success);">✅ Cargada</span>`;
        };
        reader.readAsDataURL(file);
    }
};

async function savePlayer() {
    const nombre = document.getElementById('edit-name').value.trim();
    const email = document.getElementById('edit-email').value.trim();
    const telefono = document.getElementById('edit-phone').value.trim();
    const bday = document.getElementById('edit-bday').value;
    if (!nombre) { showMessage('error', 'El nombre es obligatorio'); return; }

    let imagenFinal = window.nuevaFotoPerfil;
    if (!imagenFinal && editingId) {
        const p = players.find(x => x.id == editingId);
        if (p) imagenFinal = p.img;
    }
    if (!imagenFinal) imagenFinal = `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(nombre)}`;

    const jugadorData = { id: editingId, name: nombre, email, phone: telefono, bday, img: imagenFinal };
    showLoading(true);
    try {
        const res = await apiRequest('save_player.php', 'POST', jugadorData);
        if (res.success) {
            showMessage('success', editingId ? 'Jugador actualizado' : 'Jugador creado');
            closeEditor();
            await loadPlayers();
            if (editingId) { await renderRanking(); await renderStats(); await loadParejasStats(); }
        } else showMessage('error', res.error || 'Error al guardar');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

async function deletePlayer() {
    if (!editingId) return;
    const p = players.find(x => x.id == editingId);
    if (!p) return;
    if (!confirm(`¿Eliminar al jugador "${p.name}"?`)) return;
    showLoading(true);
    try {
        const res = await apiRequest('delete_player.php', 'POST', { id: editingId });
        if (res.success) {
            showMessage('success', 'Jugador eliminado');
            closeEditor();
            await loadPlayers();
            await renderRanking(); await renderStats(); await loadParejasStats();
        } else showMessage('error', res.error || 'Error');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

async function cambiarPassword() {
    if (!editingId) return;
    const newPass = document.getElementById('new-password').value;
    const confirmPass = document.getElementById('confirm-password').value;
    const msgDiv = document.getElementById('password-message');
    if (newPass.length < 4 || newPass !== confirmPass) { msgDiv.innerHTML = '<span style="color:var(--danger);">Inválida o no coincide</span>'; return; }
    showLoading(true);
    try {
        const res = await apiRequest('cambiar_password.php', 'POST', { jugador_id: editingId, nueva_password: newPass });
        if (res.success) { msgDiv.innerHTML = '<span style="color:var(--success);">✅ Cambiada</span>'; setTimeout(() => { msgDiv.innerHTML = ''; }, 3000); }
        else msgDiv.innerHTML = `<span style="color:var(--danger);">${res.error}</span>`;
    } catch (error) { msgDiv.innerHTML = '<span style="color:var(--danger);">Error</span>'; }
    finally { showLoading(false); }
}

// ============================================
// ESTADÍSTICAS DE PAREJAS
// ============================================

function mostrarTop(tipo) {
    topActual = tipo;
    document.querySelectorAll('.top-btn').forEach(btn => btn.classList.remove('active'));
    const btnActivo = document.getElementById(`btn-${tipo}`);
    if (btnActivo) btnActivo.classList.add('active');
    
    if (!parejasData) { document.getElementById('top-rayas-content').innerHTML = '<div style="text-align:center; color:var(--gray); padding:12px;">No hay datos</div>'; return; }
    
    let dataActual = parejasData;
    if (anioParejasActual !== 'global') dataActual = parejasData.parejas_por_anio ? parejasData.parejas_por_anio[anioParejasActual] : null;
    if (!dataActual) return;
    
    let datos = [];
    switch(tipo) {
        case 'rayas_totales': datos = dataActual.top_rayas_totales || []; break;
        case 'rayas_ganadas': datos = dataActual.top_rayas_ganadas || []; break;
        case 'rayas_perdidas': datos = dataActual.top_rayas_perdidas || []; break;
    }
    if (datos.length === 0) { document.getElementById('top-rayas-content').innerHTML = '<div style="text-align:center; color:var(--gray); padding:12px;">Sin datos</div>'; return; }
    
    let html = '';
    datos.forEach((p, i) => {
        const valor = tipo === 'rayas_totales' ? (p.rayas_totales || 0) : tipo === 'rayas_ganadas' ? (p.rayas_ganadas || 0) : (p.rayas_perdidas || 0);
        const color = tipo === 'rayas_perdidas' ? 'var(--danger)' : 'var(--success)';
        const nombre1 = p.jugador1_nombre || 'Jugador', nombre2 = p.jugador2_nombre || 'Jugador';
        const img1 = p.jugador1_img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${nombre1}`;
        const img2 = p.jugador2_img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${nombre2}`;
        html += `
            <div class="pareja-card" style="border-left: 3px solid ${color}; margin-bottom: 6px;">
                <div style="width:25px; font-size:13px; font-weight:bold; color:var(--gray);">#${i+1}</div>
                <div class="pareja-avatars"><img src="${img1}" style="width:32px;height:32px;border-radius:50%;"><img src="${img2}" style="width:32px;height:32px;border-radius:50%;margin-left:-8px;"></div>
                <div class="pareja-info"><div class="pareja-nombre">${escapeHtml(nombre1.split(' ')[0])} & ${escapeHtml(nombre2.split(' ')[0])}</div><div class="pareja-stats">${p.victorias}V ${p.derrotas}D · ${p.veces_jugadas}J</div></div>
                <div class="pareja-record" style="color:${color}; font-weight:bold;">${valor >= 0 ? '+' : ''}${valor}R</div>
            </div>`;
    });
    document.getElementById('top-rayas-content').innerHTML = html;
}

async function loadParejasStats() {
    if (!grupoActual) return;
    try {
        showLoading(true);
        const res = await apiRequest(`get_stats_parejas.php?grupo_id=${grupoActual.id}`);
        if (!res.success) { showMessage('error', res.error || 'Error'); return; }
        parejasData = res;
        
        const statsView = document.getElementById('view-stats');
        if (statsView) {
            let selector = document.getElementById('parejas-selector-anio');
            if (!selector) {
                selector = document.createElement('div');
                selector.id = 'parejas-selector-anio';
                selector.style.marginBottom = '15px';
                selector.style.textAlign = 'center';
                statsView.insertBefore(selector, statsView.firstChild);
            }
            let opciones = `<option value="global" ${anioParejasActual === 'global' ? 'selected' : ''}>🏆 Global</option>`;
            if (res.anios_disponibles) {
                res.anios_disponibles.forEach(a => {
                    opciones += `<option value="${a}" ${anioParejasActual === a ? 'selected' : ''}>📅 Temporada ${a}</option>`;
                });
            }
            selector.innerHTML = `<select class="player-select" style="width: 100%; max-width: 250px; padding: 8px; border-radius: 8px; background: #2c2c2e; color: var(--gold); border: 1px solid var(--gold); font-weight: bold;" onchange="cambiarAnioParejas(this.value)">${opciones}</select>`;
        }
        dibujarEstadisticasParejas();
    } catch (error) { showMessage('error', 'Error cargando estadísticas'); }
    finally { showLoading(false); }
}

function cambiarAnioParejas(nuevoAnio) { anioParejasActual = nuevoAnio; dibujarEstadisticasParejas(); }

function dibujarEstadisticasParejas() {
    if (!parejasData) return;
    let dataActual = parejasData;
    if (anioParejasActual !== 'global') {
        dataActual = parejasData.parejas_por_anio ? parejasData.parejas_por_anio[anioParejasActual] : null;
        if (!dataActual) return;
    }
    
    if (!dataActual.parejas || dataActual.parejas.length === 0) {
        const msg = '<div style="text-align:center; color:var(--gray); padding:12px;">Sin datos para este período.</div>';
        document.getElementById('mejores-parejas').innerHTML = msg;
        document.getElementById('peores-parejas').innerHTML = msg;
        document.getElementById('resumen-parejas').innerHTML = msg;
        document.getElementById('tabla-parejas').innerHTML = msg;
        document.getElementById('top-rayas-content').innerHTML = msg;
        return;
    }
    
    let mejoresHtml = '';
    (dataActual.mejores_parejas || []).forEach((p, i) => {
        const dif = p.diferencia || 0;
        const nom1 = p.jugador1_nombre || 'J', nom2 = p.jugador2_nombre || 'J';
        const img1 = p.jugador1_img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${nom1}`;
        const img2 = p.jugador2_img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${nom2}`;
        mejoresHtml += `
            <div class="pareja-card" style="border-left: 3px solid var(--success); margin-bottom: 8px;">
                <div style="width:30px; font-size:14px; font-weight:bold; color:var(--gold);">#${i+1}</div>
                <div class="pareja-avatars"><img src="${img1}" style="width:36px;height:36px;border-radius:50%;"><img src="${img2}" style="width:36px;height:36px;border-radius:50%;margin-left:-8px;"></div>
                <div class="pareja-info"><div class="pareja-nombre">${escapeHtml(nom1)} & ${escapeHtml(nom2)}</div><div class="pareja-stats">${p.victorias}V ${p.derrotas}D · ${p.porcentaje_victorias}%</div></div>
                <div class="pareja-record" style="color:${dif >= 0 ? 'var(--success)' : 'var(--danger)'}; font-weight:bold;">${dif >= 0 ? '+' : ''}${dif}R</div>
            </div>`;
    });
    document.getElementById('mejores-parejas').innerHTML = mejoresHtml || '<div style="text-align:center; color:var(--gray); padding:12px;">Sin datos</div>';
    
    let peoresHtml = '';
    (dataActual.peores_parejas || []).forEach((p, i) => {
        const dif = p.diferencia || 0;
        const nom1 = p.jugador1_nombre || 'J', nom2 = p.jugador2_nombre || 'J';
        const img1 = p.jugador1_img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${nom1}`;
        const img2 = p.jugador2_img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${nom2}`;
        peoresHtml += `
            <div class="pareja-card" style="border-left: 3px solid var(--danger); margin-bottom: 8px;">
                <div style="width:30px; font-size:14px; font-weight:bold; color:var(--gray);">#${i+1}</div>
                <div class="pareja-avatars"><img src="${img1}" style="width:36px;height:36px;border-radius:50%;"><img src="${img2}" style="width:36px;height:36px;border-radius:50%;margin-left:-8px;"></div>
                <div class="pareja-info"><div class="pareja-nombre">${escapeHtml(nom1)} & ${escapeHtml(nom2)}</div><div class="pareja-stats">${p.victorias}V ${p.derrotas}D · ${p.porcentaje_victorias}%</div></div>
                <div class="pareja-record" style="color:${dif >= 0 ? 'var(--success)' : 'var(--danger)'}; font-weight:bold;">${dif >= 0 ? '+' : ''}${dif}R</div>
            </div>`;
    });
    document.getElementById('peores-parejas').innerHTML = peoresHtml || '<div style="text-align:center; color:var(--gray); padding:12px;">Sin datos</div>';
    
    let resumenHtml = '<div class="stats-grid">';
    resumenHtml += `<div class="stat-card"><div class="stat-title">Total Parejas</div><div class="stat-value">${dataActual.total_parejas || 0}</div></div>`;
    resumenHtml += `<div class="stat-card"><div class="stat-title">Juegos</div><div class="stat-value">${dataActual.total_juegos_analizados || 0}</div></div>`;
    resumenHtml += `<div class="stat-card"><div class="stat-title">Rayas Netas</div><div class="stat-value ${(dataActual.total_rayas_neta || 0) >= 0 ? 'txt-pos' : 'txt-neg'}">${(dataActual.total_rayas_neta || 0) >= 0 ? '+' : ''}${dataActual.total_rayas_neta || 0}</div></div>`;
    resumenHtml += '</div>';
    document.getElementById('resumen-parejas').innerHTML = resumenHtml;
    
    const parejasOrdenadas = [...(dataActual.parejas || [])];
    parejasOrdenadas.sort((a, b) => b.veces_jugadas - a.veces_jugadas || b.rayas_totales - a.rayas_totales);
    let tablaHtml = `<div style="overflow-x: auto;"><table class="parejas-table" style="width:100%; border-collapse: collapse; font-size: 12px;"><thead><tr style="background: #2c2c2e; border-bottom: 2px solid var(--gold);"><th style="padding: 10px 8px; text-align: left; color: var(--gold);">Pareja</th><th style="padding: 10px 8px; text-align: center; color: var(--gold);">J</th><th style="padding: 10px 8px; text-align: center; color: var(--gold);">V-D</th><th style="padding: 10px 8px; text-align: center; color: var(--gold);">%</th><th style="padding: 10px 8px; text-align: center; color: var(--success);">R+</th><th style="padding: 10px 8px; text-align: center; color: var(--danger);">R-</th><th style="padding: 10px 8px; text-align: center; color: var(--gold);">±</th></tr></thead><tbody>`;
    for (const p of parejasOrdenadas) {
        const dif = p.diferencia || 0;
        const nom1 = p.jugador1_nombre || 'J', nom2 = p.jugador2_nombre || 'J';
        const img1 = p.jugador1_img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${nom1}`;
        const img2 = p.jugador2_img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${nom2}`;
        tablaHtml += `<tr style="border-bottom: 1px solid #333;"><td style="padding: 8px 8px; text-align: left;"><div style="display: flex; align-items: center; gap: 8px;"><div style="display: flex; align-items: center;"><img src="${img1}" style="width: 28px; height: 28px; border-radius: 50%;"><span style="margin: 0 2px;">+</span><img src="${img2}" style="width: 28px; height: 28px; border-radius: 50%;"></div><div style="display: flex; flex-direction: column; font-size: 10px;"><span>${escapeHtml(nom1)}</span><span>${escapeHtml(nom2)}</span></div></div></td><td style="padding: 8px 8px; text-align: center;">${p.veces_jugadas}</td><td style="padding: 8px 8px; text-align: center;">${p.victorias}-${p.derrotas}</td><td style="padding: 8px 8px; text-align: center;">${p.porcentaje_victorias}%</td><td style="padding: 8px 8px; text-align: center; color: var(--success);">+${p.rayas_ganadas}</td><td style="padding: 8px 8px; text-align: center; color: var(--danger);">-${p.rayas_perdidas}</td><td style="padding: 8px 8px; text-align: center; ${dif >= 0 ? 'color: var(--success);' : 'color: var(--danger);'} font-weight: bold;">${dif >= 0 ? '+' : ''}${dif}</td></tr>`;
    }
    tablaHtml += `</tbody></table></div>`;
    document.getElementById('tabla-parejas').innerHTML = tablaHtml;
    mostrarTop(topActual);
}

async function recalcularEstadisticas() {
    if (!confirm('¿Recalcular todas las estadísticas?')) return;
    showLoading(true);
    try {
        const res = await apiRequest('recalcular_estadisticas.php', 'POST');
        if (res.success) { showMessage('success', res.message); await renderStats(); await loadParejasStats(); await renderRanking(); }
        else showMessage('error', res.error || 'Error');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

// ============================================
// FLUJO DEL JUEGO
// ============================================

function showHandSelector() {
    const eqA = [], eqB = [], desc = [];
    if (active?.currentMatch) {
        active.currentMatch.a.forEach(i => eqA.push(active.jugadores[i]));
        active.currentMatch.b.forEach(i => eqB.push(active.jugadores[i]));
        if (active.currentMatch.resting) active.currentMatch.resting.forEach(i => desc.push(active.jugadores[i]));
    }
    const listDiv = document.getElementById('hand-selector-list');
    listDiv.innerHTML = '';
    if (!eqA.length && !eqB.length) {
        const n = +document.getElementById('round-type').value;
        const numSelectores = n === 7 ? 6 : n;
        const names = Array.from({length:numSelectores}, (_,i) => document.getElementById('sel-'+i).value);
        if (n === 4) names.forEach((name,i) => { const p = players.find(p=>p.name===name); if (p) (i<2?eqA:eqB).push({n:p.name,id:p.id,img:p.img}); });
        else if (n === 5) names.forEach((name,i) => { const p = players.find(p=>p.name===name); if (p) { if (i<2) eqA.push({n:p.name,id:p.id,img:p.img}); else if (i<4) eqB.push({n:p.name,id:p.id,img:p.img}); else desc.push({n:p.name,id:p.id,img:p.img}); } });
        else if (n === 6 && active.p1 && active.p2) { active.p1.forEach(i => eqA.push(active.jugadores[i])); active.p2.forEach(i => eqB.push(active.jugadores[i])); if (active.p3) active.p3.forEach(i => desc.push(active.jugadores[i])); }
        else if (n === 7 && active.currentMatch) { active.currentMatch.a.forEach(i => eqA.push(active.jugadores[i])); active.currentMatch.b.forEach(i => eqB.push(active.jugadores[i])); if (active.currentMatch.resting) active.currentMatch.resting.forEach(i => desc.push(active.jugadores[i])); }
    }
    const card = (player) => {
        if (!player) return '';
        const p = players.find(p=>p.name===player.n)||player;
        return `<div class="selector-player-card" onclick="selectHandPlayer('${p.id||player.id}')" id="player-${p.id||player.id}"><img src="${p.img}" class="selector-player-avatar" onerror="this.src='https://api.dicebear.com/7.x/avataaars/svg?seed=${p.id||p.n}'"><span class="selector-player-name">${escapeHtml(p.n||p.name)}</span><div class="selector-hand-indicator">👑</div></div>`;
    };
    let html = '';
    if (eqA.length) html += `<div class="selector-team"><div class="selector-team-header"><span>⚔️</span><span>EQUIPO A</span></div><div class="selector-players-grid">${eqA.map(card).join('')}</div></div>`;
    if (eqB.length) html += `<div class="selector-team"><div class="selector-team-header"><span>🛡️</span><span>EQUIPO B</span></div><div class="selector-players-grid">${eqB.map(card).join('')}</div></div>`;
    if (desc.length) html += `<div class="selector-team"><div class="selector-team-header"><span>⏳</span><span>DESCANSA</span></div><div class="selector-players-grid">${desc.map(card).join('')}</div></div>`;
    listDiv.innerHTML = html;
    document.getElementById('hand-selector-overlay').style.display = 'flex';
    handPlayerId = null;
}

function selectHandPlayer(id) {
    document.querySelectorAll('.selector-player-card').forEach(e => e.classList.remove('selected'));
    document.getElementById(`player-${id}`)?.classList.add('selected');
    handPlayerId = id;
}

function closeHandSelector() {
    if (!handPlayerId) { showMessage('error', 'Selecciona la mano'); return; }
    document.getElementById('hand-selector-overlay').style.display = 'none';
    active.handPlayerId = handPlayerId;
    prepareStarter();
    document.getElementById('screen-setup').style.display = 'none';
    document.getElementById('screen-game').style.display = 'block';
}

async function beginRonda() {
    const n = +document.getElementById('round-type').value;
    const numSelectores = n === 7 ? 6 : n;
    const names = Array.from({length:numSelectores}, (_,i) => document.getElementById('sel-'+i).value);
    if (names.includes('')) { showMessage('error', 'Selecciona todos los jugadores'); return; }
    if (n === 7 && names.length !== 6) { showMessage('error', 'Requiere 6 jugadores'); return; }
    
    if (currentPartidaId) {
        try {
            const checkRes = await apiRequest(`verificar_partida.php?partida_id=${currentPartidaId}`);
            if (checkRes && checkRes.estado === 'completada') currentPartidaId = null;
        } catch(e) { currentPartidaId = null; }
    }
    handPlayerId = null;
    active = { tipo: n, fecha: new Date().toLocaleString(), jugadores: names.map(n => { const p = players.find(p=>p.name===n); return { n, r:0, j:0, id:p?.id, email:p?.email, phone:p?.phone, img:p?.img||'' }; }), juegoNum: 1, log: [], handPlayerId: null };
    if (n === 6) {
        active.numRonda = 1; active.usedPairs = []; active.allPairCombinations = generateAllPairs();
        active.p1 = [0,1]; active.p2 = [2,3]; active.p3 = [4,5];
        active.usedPairs.push('0-1','2-3','4-5'); ultimoDescanso = null;
    }
    try {
        currentPartidaId = await crearPartidaEnMySQL(n, active.jugadores);
        prepareStarterForHandSelection();
    } catch (e) { showMessage('error', 'Error al crear partida'); }
}

function prepareStarterForHandSelection() {
    const n = active.tipo, j = active.juegoNum;
    scoresA = []; scoresB = []; lastPuntosEnviados = { a: 0, b: 0 };
    if (currentPartidaId) limpiarPuntosParciales();
    if (n === 4) { const c = [[0,1,2,3],[0,2,1,3],[0,3,1,2]][j-1]; active.currentMatch = { a: [c[0],c[1]], b: [c[2],c[3]], resting: [] }; }
    else if (n === 5) { const c = [[0,1,2,3,4],[0,2,3,4,1],[0,3,4,1,2],[0,4,1,2,3],[2,4,1,3,0]][j-1]; active.currentMatch = { a: [c[0],c[1]], b: [c[2],c[3]], resting: [c[4]] }; }
    else if (n === 6) { if (j === 1) active.currentMatch = { a: active.p1, b: active.p2, resting: active.p3 }; else if (j === 2) active.currentMatch = { a: active.lastWinner, b: active.p3, resting: active.lastLoser }; else active.currentMatch = { a: active.lastLoser, b: active.p3, resting: active.lastWinner }; }
    else if (n === 7) { const juego = JUEGOS_RONDA6_COMPLETA[j-1]; active.currentMatch = { a: juego.a, b: juego.b, resting: juego.resting, especial: juego.especial || false }; }
    showHandSelector();
}

function prepareStarter() {
    if (active.currentMatch.especial) {
        const warningDiv = document.getElementById('descanso-info');
        warningDiv.innerHTML = `<div class="special-warning"><div class="special-title">⚠️ REGLA ESPECIAL ⚠️</div><div>Solo cuentan los puntos de:</div><div class="special-players"><div class="rest-player-item"><img src="${players.find(x => x.name === active.jugadores[2].n)?.img}" class="rest-img"><span>${escapeHtml(active.jugadores[2].n)}</span></div><div class="rest-player-item"><img src="${players.find(x => x.name === active.jugadores[1].n)?.img}" class="rest-img"><span>${escapeHtml(active.jugadores[1].n)}</span></div></div></div>`;
    } else {
        const dDiv = document.getElementById('descanso-info');
        if (active.currentMatch.resting?.length) {
            let html = `<div class="descanso-badge"><span>Descansa:</span>`;
            active.currentMatch.resting.forEach(i => { const p = players.find(x => x.name === active.jugadores[i].n); if(p) html += `<div class="rest-player-item"><img src="${p.img}" class="rest-img"> <span>${escapeHtml(p.name)}</span></div>`; });
            dDiv.innerHTML = html + `</div>`;
        } else dDiv.innerHTML = '';
    }
    loadMatch();
}

function loadMatch() {
    scoresA = []; scoresB = []; lastPuntosEnviados = { a: 0, b: 0 };
    recalc('A'); recalc('B');
    document.getElementById('btn-next').style.display = 'none';
    if (currentPartidaId && active.juegoNum) limpiarPuntosParciales();
    const totalJuegos = active.tipo == 7 ? 8 : (active.tipo == 5 ? 5 : 3);
    document.getElementById('game-number').innerText = `Juego ${active.juegoNum}/${totalJuegos}`;
    const draw = (inds) => inds.map(i => { const p = players.find(x => x.name === active.jugadores[i].n); const isHand = p?.id == active.handPlayerId; return `<div class="avatar-container"><img src="${p?.img||''}" class="game-avatar">${isHand?'<span class="star-badge">👑</span>':''}</div>`; }).join('');
    document.getElementById('game-imgs-a').innerHTML = draw(active.currentMatch.a);
    document.getElementById('game-imgs-b').innerHTML = draw(active.currentMatch.b);
    document.getElementById('names-a').innerText = active.currentMatch.a.map(i=>active.jugadores[i].n).join(" & ");
    document.getElementById('names-b').innerText = active.currentMatch.b.map(i=>active.jugadores[i].n).join(" & ");
    if (active.tipo === 6) document.getElementById('game-header').innerText = `Ronda ${active.numRonda} - Juego ${active.juegoNum}`;
    else if (active.tipo === 7) document.getElementById('game-header').innerText = `Ronda Completa - Juego ${active.juegoNum}/8${active.currentMatch.especial ? ' ⚠️ ESPECIAL' : ''}`;
    else document.getElementById('game-header').innerText = `Juego ${active.juegoNum} (Ronda de ${active.tipo})`;
}

function sumPts(t) {
    const inp = document.getElementById('pts-'+t.toLowerCase());
    const v = parseInt(inp.value);
    if (isNaN(v) || v<=0) { showMessage('error', 'Número inválido'); return; }
    (t==='A'?scoresA:scoresB).push(v); recalc(t); inp.value = '';
}

function sumEmpate(t) { (t==='A'?scoresA:scoresB).push(0); recalc(t); }
function deletePoint(t, idx) { (t==='A'?scoresA:scoresB).splice(idx,1); recalc(t); }

function recalc(t) {
    const list = t==='A'?scoresA:scoresB;
    const total = list.reduce((a,b)=>a+b,0);
    document.getElementById('score-'+t.toLowerCase()).innerText = total;
    let running = 0;
    document.getElementById('list-'+t.toLowerCase()).innerHTML = list.map((v,i)=>{ running += v; return `<div class="points-entry" onclick="deletePoint('${t}',${i})"><span>${v===0?'EMPATE':'+'+v}</span><span>(${running})<span class="delete-point">✖</span></span></div>`; }).reverse().join('');
    const totalA = scoresA.reduce((a,b)=>a+b,0);
    const totalB = scoresB.reduce((a,b)=>a+b,0);
    document.getElementById('btn-next').style.display = (totalA>=PUNTOS_VICTORIA || totalB>=PUNTOS_VICTORIA) ? 'block' : 'none';
    guardarPuntosParciales();
}

async function registrarJuego() {
    const totalA = scoresA.reduce((a,b)=>a+b,0);
    const totalB = scoresB.reduce((a,b)=>a+b,0);
    if (!totalA && !totalB) { showMessage('error', 'Ingresa puntos'); return; }
    const winA = totalA > totalB;
    const ptsW = winA ? totalA : totalB, ptsL = winA ? totalB : totalA;
    let r = (ptsL <= 0) ? 3 : (ptsL < 51 ? 2 : 1);
    const wIdx = winA ? active.currentMatch.a : active.currentMatch.b;
    const lIdx = winA ? active.currentMatch.b : active.currentMatch.a;
    if (active.currentMatch.especial) {
        wIdx.forEach(i => { if (i === 1 || i === 2) { active.jugadores[i].r += r; active.jugadores[i].j++; } });
        lIdx.forEach(i => { if (i === 1 || i === 2) { active.jugadores[i].r -= r; active.jugadores[i].j++; } });
        showMessage('info', '⚠️ Solo 2 jugadores reciben puntos');
    } else {
        wIdx.forEach(i => { active.jugadores[i].r += r; active.jugadores[i].j++; });
        lIdx.forEach(i => { active.jugadores[i].r -= r; active.jugadores[i].j++; });
    }
    const handPlayer = players.find(p => p.id == active.handPlayerId);
    const juegoData = { partida_id: currentPartidaId, num_juego: active.juegoNum, num_ronda: active.numRonda || 1, ganadores: wIdx.map(i => active.jugadores[i].n), perdedores: lIdx.map(i => active.jugadores[i].n), pts_ganador: ptsW, pts_perdedor: ptsL, rayas: r, jugador_mano: handPlayer ? handPlayer.name : '', especial: active.currentMatch.especial || false, jugadores_especiales: active.currentMatch.especial ? [active.jugadores[1].n, active.jugadores[2].n] : [] };
    try {
        await guardarJuegoEnMySQL(juegoData);
        await limpiarPuntosParciales();
        scoresA = []; scoresB = []; lastPuntosEnviados = { a: 0, b: 0 };
        try { localStorage.setItem('domino_actualizar_dashboard', Date.now().toString()); setTimeout(() => localStorage.removeItem('domino_actualizar_dashboard'), 500); } catch(e) {}
        active.log.push({ j: active.juegoNum, gan: wIdx.map(i => ({ nombre: active.jugadores[i].n })), per: lIdx.map(i => ({ nombre: active.jugadores[i].n })), r, ptsW, ptsL, numRonda: active.numRonda || 1, resting: active.currentMatch.resting || [], mano: handPlayer ? handPlayer.name : '', especial: active.currentMatch.especial || false });
        if (active.juegoNum === 1) { active.lastWinner = wIdx; active.lastLoser = lIdx; }
        if (active.tipo === 6 && active.currentMatch.resting && active.currentMatch.resting.length === 2) {
            if (active.juegoNum === 3) ultimoDescanso = [...active.currentMatch.resting];
        }
        active.juegoNum++;
        const limit = JUEGOS_POR_TIPO[active.tipo];
        if (active.juegoNum <= limit) { recalc('A'); recalc('B'); prepareStarterForHandSelection(); document.getElementById('btn-next').innerText = 'REGISTRAR JUEGO'; }
        else {
            document.getElementById('btn-next').style.display = 'none';
            if (active.tipo === 6) { let nuevas = getUniquePairs(); if (nuevas) showNextRoundInfo(nuevas); else { showMessage('info', 'Fin'); finalizarRonda(); } }
            else finalizarRonda();
        }
    } catch (error) { showMessage('error', `Error guardando juego: ${error.message}`); }
}

function generateAllPairs() {
    const pairs = [];
    for (let i=0; i<5; i++) for (let j=i+1; j<6; j++) pairs.push([i,j]);
    const valid = [];
    for (let a=0; a<pairs.length; a++) for (let b=a+1; b<pairs.length; b++) for (let c=b+1; c<pairs.length; c++) if (new Set([...pairs[a],...pairs[b],...pairs[c]]).size === 6) valid.push({ p1:pairs[a].sort(), p2:pairs[b].sort(), p3:pairs[c].sort() });
    return valid;
}

function getUniquePairs() {
    if (!active.allPairCombinations) active.allPairCombinations = generateAllPairs();
    let avail = active.allPairCombinations.filter(c => !active.usedPairs.includes(c.p1.join('-')) && !active.usedPairs.includes(c.p2.join('-')) && !active.usedPairs.includes(c.p3.join('-')));
    if (avail.length === 0) { showMessage('info', 'No es posible formar nuevas parejas'); return null; }
    let seleccion = avail[Math.floor(Math.random() * avail.length)];
    if (ultimoDescanso && ultimoDescanso.length === 2) {
        const d1 = ultimoDescanso[0], d2 = ultimoDescanso[1];
        let mejorOpcion = null;
        for (let combo of avail) if (!combo.p3.includes(d1) && !combo.p3.includes(d2)) { mejorOpcion = combo; break; }
        if (!mejorOpcion) for (let combo of avail) if (!combo.p3.includes(d1) || !combo.p3.includes(d2)) { mejorOpcion = combo; break; }
        if (mejorOpcion) seleccion = mejorOpcion;
    }
    ultimoDescanso = null;
    return seleccion;
}

function showNextRoundInfo(nuevas) {
    pendingNewPairs = nuevas;
    const get = i => { const p = active.jugadores[i]; const pl = players.find(x=>x.name===p.n); return { name:p.n, img:pl?.img||`https://api.dicebear.com/7.x/avataaars/svg?seed=${p.n}` }; };
    const jugadorA1 = get(nuevas.p1[0]), jugadorA2 = get(nuevas.p1[1]);
    const jugadorB1 = get(nuevas.p2[0]), jugadorB2 = get(nuevas.p2[1]);
    const descanso1 = get(nuevas.p3[0]), descanso2 = get(nuevas.p3[1]);
    document.getElementById('next-round-info').innerHTML = `<div class="next-round-info"><div class="next-round-title">🎲 Próximos Enfrentamientos</div><div class="next-round-pair"><div class="pair-team"><div class="pair-player"><img src="${jugadorA1.img}"><span class="player-name">${escapeHtml(jugadorA1.name)}</span></div><div class="pair-player"><img src="${jugadorA2.img}"><span class="player-name">${escapeHtml(jugadorA2.name)}</span></div></div><div class="vs-badge">VS</div><div class="pair-team"><div class="pair-player"><img src="${jugadorB1.img}"><span class="player-name">${escapeHtml(jugadorB1.name)}</span></div><div class="pair-player"><img src="${jugadorB2.img}"><span class="player-name">${escapeHtml(jugadorB2.name)}</span></div></div><div class="rest-section"><div class="rest-title">⏳ Descansan</div><div class="rest-players"><div class="rest-player"><img src="${descanso1.img}"><span class="player-name">${escapeHtml(descanso1.name)}</span></div><div class="rest-player"><img src="${descanso2.img}"><span class="player-name">${escapeHtml(descanso2.name)}</span></div></div></div></div></div>`;
    document.getElementById('next-round-overlay').style.display = 'flex';
}

function cancelNextRound() { document.getElementById('next-round-overlay').style.display = 'none'; pendingNewPairs = null; finalizarRonda(); }

function confirmNextRound() {
    document.getElementById('next-round-overlay').style.display = 'none';
    if (!pendingNewPairs) return;
    active.p1 = pendingNewPairs.p1; active.p2 = pendingNewPairs.p2; active.p3 = pendingNewPairs.p3;
    active.usedPairs.push(pendingNewPairs.p1.join('-'), pendingNewPairs.p2.join('-'), pendingNewPairs.p3.join('-'));
    if (active.tipo === 6) active.numRonda = (active.numRonda || 0) + 1;
    active.juegoNum = 1; active.lastWinner = null; active.lastLoser = null; handPlayerId = null;
    scoresA = []; scoresB = []; lastPuntosEnviados = { a: 0, b: 0 };
    if (currentPartidaId) limpiarPuntosParciales();
    prepareStarterForHandSelection();
}

async function finalizarRonda() {
    if (currentPartidaId) {
        await limpiarPuntosParciales();
        try { await apiRequest('finalizar_partida.php', 'POST', { partida_id: currentPartidaId }); } catch (error) {}
    }
    document.getElementById('screen-game').style.display = 'none';
    document.getElementById('screen-setup').style.display = 'block';
    showTab('play');
    showMessage('success', 'Ronda completada');
    await loadHistory(); await loadParejasStats(); await renderRanking();
    currentPartidaId = null; active = {};
}

async function abandonarRonda() {
    if (!confirm('⚠️ ¿ABANDONAR PARTIDA?')) return;
    if (currentPartidaId) { await limpiarPuntosParciales(); try { await apiRequest('finalizar_partida.php', 'POST', { partida_id: currentPartidaId }); } catch (error) {} }
    document.getElementById('screen-game').style.display = 'none';
    document.getElementById('screen-setup').style.display = 'block';
    showTab('play');
    showMessage('info', 'Partida abandonada');
    await loadHistory(); await loadParejasStats(); await renderRanking();
    currentPartidaId = null; active = {}; scoresA = []; scoresB = []; handPlayerId = null;
}

// ============================================
// RENDERIZADO
// ============================================

function showTab(t) {
    if ((t === 'edit' || t === 'sett' || t === 'grupo') && usuarioActual && usuarioActual.rol !== 'admin') {
        showMessage('error', 'Sin permiso');
        return;
    }
    document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
    document.getElementById('view-'+t).style.display = 'block';
    document.querySelectorAll('.btn-tab').forEach(b => b.classList.toggle('active', b.getAttribute('onclick').includes(`'${t}'`)));

    if (t === 'stats') { renderStats(); loadParejasStats(); }
    if (t === 'hist') { renderHistory(); }
    if (t === 'rank') { renderRanking(); }
    if (t === 'perfil') { cargarPerfil(); }
    if (t === 'grupo') { cargarDatosGrupo(); }
}

function createSelectors() {
    const n = +document.getElementById('round-type').value;
    const numSelectores = n === 7 ? 6 : n;
    const area = document.getElementById('selector-grid'); area.innerHTML = '';
    let ordenSelectores = [], etiquetas = [];
    if (n === 7) { ordenSelectores = [0, 3, 2, 4, 1, 5]; etiquetas = ['J1', 'J4', 'J3', 'J5', 'J2', 'J6']; }
    else if (n === 4) { ordenSelectores = [0, 1, 2, 3]; etiquetas = ['J1', 'J2', 'J3', 'J4']; }
    else if (n === 5) { ordenSelectores = [0, 1, 2, 3, 4]; etiquetas = ['J1', 'J2', 'J3', 'J4', 'J5']; }
    else if (n === 6) { ordenSelectores = [0, 1, 2, 3, 4, 5]; etiquetas = ['J1', 'J2', 'J3', 'J4', 'J5', 'J6']; }
    else { ordenSelectores = Array.from({length: n}, (_, i) => i); etiquetas = Array.from({length: n}, (_, i) => `J${i+1}`); }
    for (let idx = 0; idx < ordenSelectores.length; idx++) {
        const posicionReal = ordenSelectores[idx], etiqueta = etiquetas[idx];
        area.innerHTML += `<div class="select-wrapper" data-posicion="${posicionReal}"><img id="sel-avatar-${posicionReal}" class="select-avatar-preview" src=""><select id="sel-${posicionReal}" class="player-select" onchange="updateOptions()"><option value="">-- ${etiqueta} --</option></select></div>`;
    }
    updateOptions();
}

function updateOptions() {
    const n = +document.getElementById('round-type').value;
    const numSelectores = n === 7 ? 6 : n;
    const selNames = Array.from({length:numSelectores}, (_,i) => { const sel = document.getElementById('sel-'+i); return sel ? sel.value : ''; });
    for (let i = 0; i < numSelectores; i++) {
        const sel = document.getElementById('sel-'+i); if (!sel) continue;
        const av = document.getElementById('sel-avatar-'+i); const curr = selNames[i]; const p = players.find(x=>x.name===curr);
        if (p) { av.src = p.img; av.style.display = 'block'; } else { av.style.display = 'none'; }
        let opts = `<option value="">-- Jugador ${i+1} --</option>`;
        players.forEach(p => { if (!selNames.some((v,idx) => v===p.name && idx!==i)) opts += `<option value="${p.name}" ${curr===p.name?'selected':''}>${p.name}</option>`; });
        sel.innerHTML = opts;
    }
}

function renderPlayerList() {
    const container = document.getElementById('player-list');
    if (!players || players.length === 0) { container.innerHTML = '<div class="empty-state">Sin jugadores</div>'; return; }
    container.innerHTML = players.map(p => `
        <div class="player-item" ${esAdmin ? `onclick="openEditor(${p.id})"` : 'style="cursor: default;"'}>
            <img src="${p.img}" class="player-avatar" onerror="this.src='https://api.dicebear.com/7.x/avataaars/svg?seed=${p.id}'">
            <div class="player-info"><div class="player-name">${escapeHtml(p.name)}</div>${p.email ? `<div class="player-email">${escapeHtml(p.email)}</div>` : ''}</div>
        </div>`).join('');
}

// ============================================
// RANKING Y EVOLUCIÓN
// ============================================

async function renderRanking() {
    if (!grupoActual) return;
    try {
        const res = await apiRequest(`get_ranking.php?grupo_id=${grupoActual.id}`);
        if (!res.success) return;
        window._rankingData = res;
        if (anioRankingActual !== 'global' && !res.anios_disponibles.includes(anioRankingActual)) anioRankingActual = 'global';
        
        const rankContainer = document.getElementById('view-rank');
        let selector = document.getElementById('ranking-selector-anio');
        if (!selector) {
            selector = document.createElement('div');
            selector.id = 'ranking-selector-anio';
            selector.style.marginBottom = '10px';
            selector.style.textAlign = 'center';
            rankContainer.insertBefore(selector, document.getElementById('rank-body'));
        }
        
        let opciones = `<option value="global" ${anioRankingActual === 'global' ? 'selected' : ''}>🏆 Global</option>`;
        if (res.anios_disponibles) res.anios_disponibles.forEach(a => { opciones += `<option value="${a}" ${anioRankingActual === a ? 'selected' : ''}>📅 Temporada ${a}</option>`; });
        selector.innerHTML = `<select id="ranking-anio-select" class="player-select" style="width: 100%; max-width: 250px; padding: 8px; border-radius: 8px; background: #2c2c2e; color: var(--gold); border: 1px solid var(--gold); font-weight: bold;" onchange="cambiarAnioRanking(this.value)">${opciones}</select>`;
        
        renderListaRanking();
    } catch (error) { console.error('Error ranking:', error); }
}

function cambiarAnioRanking(nuevoAnio) { anioRankingActual = nuevoAnio; renderListaRanking(); }

function renderListaRanking() {
    const res = window._rankingData; if (!res) return;
    let listaRanking = anioRankingActual === 'global' ? (res.ranking || []) : (res.ranking_por_anio[anioRankingActual] || []);
    const rankBody = document.getElementById('rank-body');
    if (listaRanking.length === 0) { rankBody.innerHTML = '<div style="text-align:center; color:var(--gray); padding:12px;">Sin datos</div>'; return; }
    rankBody.innerHTML = listaRanking.map((j, i) => `
        <div class="rank-row">
            <span style="width:25px;color:var(--gray);">${i+1}.</span>
            <img src="${j.img}" class="rank-avatar" onerror="this.src='https://api.dicebear.com/7.x/avataaars/svg?seed=${j.name}'">
            <span class="rank-name" 
                  style="cursor: pointer; text-decoration: underline dotted;"
                  data-id="${j.id}" 
                  data-nombre="${escapeHtml(j.name)}"
                  onclick="abrirEvolucionJugador(this.dataset.id, this.dataset.nombre)">
                ${escapeHtml(j.name)}
            </span>
            <span class="rank-rayas ${j.rayas_totales >= 0 ? 'txt-pos' : 'txt-neg'}">${j.rayas_totales >= 0 ? '+' : ''}${j.rayas_totales}R</span>
        </div>
    `).join('');
}

async function abrirEvolucionJugador(jugadorId, nombreJugador) {
    if (!grupoActual) { console.error('No hay grupo'); return; }
    showLoading(true);
    try {
        const res = await apiRequest(`get_player_evolution.php?grupo_id=${grupoActual.id}&jugador_id=${jugadorId}`);
        if (!res.success) { showMessage('error', res.error || 'Error'); return; }
        
        document.getElementById('player-evolution-title').textContent = `📈 Evolución de ${nombreJugador}`;
        
        if (!res.evolucion || res.evolucion.length === 0) {
            document.getElementById('player-evolution-summary').textContent = 'Sin juegos registrados.';
            document.getElementById('player-evolution-overlay').style.display = 'flex';
            return;
        }
        
        if (myEvolutionChart) { myEvolutionChart.destroy(); myEvolutionChart = null; }
        
        const labels = res.evolucion.map(e => e.fecha);
        const data = res.evolucion.map(e => e.rayas);
        const pointColors = data.map(val => val >= 0 ? '#30d158' : '#ff453a');
        
        const ctx = document.getElementById('chart-player-evolution').getContext('2d');
        myEvolutionChart = new Chart(ctx, {
            type: 'line',
            data: { labels, datasets: [{ label: 'Rayas', data, borderColor: '#ffd700', backgroundColor: 'rgba(255, 215, 0, 0.1)', tension: 0.3, fill: true, pointBackgroundColor: pointColors, pointBorderColor: '#000', pointRadius: 5, pointHoverRadius: 7, segment: { borderColor: ctx => ctx.p0.parsed.y >= 0 ? '#30d158' : '#ff453a' } }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => `Rayas: ${ctx.parsed.y >= 0 ? '+' : ''}${ctx.parsed.y}` } } }, scales: { y: { beginAtZero: false, grid: { color: '#333' }, ticks: { color: '#fff', callback: (val) => (val >= 0 ? '+' : '') + val } }, x: { grid: { color: '#222' }, ticks: { color: '#fff', maxRotation: 45, minRotation: 45 } } } }
        });
        
        const totalFinal = res.evolucion[res.evolucion.length - 1].rayas;
        const colorFinal = totalFinal >= 0 ? 'var(--success)' : 'var(--danger)';
        document.getElementById('player-evolution-summary').innerHTML = `<strong>${labels.length}</strong> días · Total: <strong style="color: ${colorFinal};">${totalFinal >= 0 ? '+' : ''}${totalFinal}R</strong>`;
        document.getElementById('player-evolution-overlay').style.display = 'flex';
    } catch (error) { console.error('Error:', error); showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

function cerrarEvolucionJugador() {
    document.getElementById('player-evolution-overlay').style.display = 'none';
    if (myEvolutionChart) { myEvolutionChart.destroy(); myEvolutionChart = null; }
}

// ============================================
// STATS GENERALES
// ============================================

async function renderStats() {
    if (!grupoActual) return;
    try {
        const res = await apiRequest(`get_stats.php?grupo_id=${grupoActual.id}`);
        if (!res.success) return;
        const stats = res.stats.sort((a,b)=>b.total_rayas-a.total_rayas);
        if (myChart) myChart.destroy();
        myChart = new Chart(document.getElementById('chartRayas'), {
            type: 'bar',
            data: { labels: stats.map(s=>s.name), datasets: [{ label: 'Rayas', data: stats.map(s=>s.total_rayas), backgroundColor: stats.map(s=>s.total_rayas>=0?'#30d158':'#ff453a') }] },
            options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, grid: { color: '#333' }, ticks: { color: '#fff' } }, x: { ticks: { color: '#fff', maxRotation: 45 } } } }
        });
        document.getElementById('stats-summary').innerHTML = stats.map(s => `
            <div class="rank-row" style="padding: 5px 8px;">
                <div style="width: 28px; display: flex; justify-content: center;"><img src="${s.img}" style="width: 26px; height: 26px; border-radius: 50%;"></div>
                <div style="flex: 1;"><div><strong>${escapeHtml(s.name)}</strong></div><div style="font-size: 9px; color: var(--gray);">${s.total_juegos} juegos</div></div>
                <div class="${s.total_rayas>=0?'txt-pos':'txt-neg'}" style="font-weight: bold;">${s.total_rayas>=0?'+':''}${s.total_rayas}R</div>
            </div>`).join('');
    } catch (error) { console.error('Error stats:', error); }
}

// ============================================
// HISTORIAL AGRUPADO POR AÑO > MES > DÍA
// ============================================

function renderHistory() {
    if (!db || !db.length) {
        document.getElementById('history-list').innerHTML = '<div style="text-align:center; color:var(--gray); padding:12px;">No hay partidas registradas para este grupo</div>';
        return;
    }

    const groupedByDay = {};
    db.slice().reverse().forEach(r => {
        const fechaStr = r.fecha || '';
        const fecha = fechaStr.split(' ')[0] || 'Fecha desconocida';
        if (!groupedByDay[fecha]) groupedByDay[fecha] = [];
        groupedByDay[fecha].push(r);
    });

    const fechas = Object.keys(groupedByDay).sort((a, b) => new Date(b) - new Date(a));
    const anios = {};
    
    fechas.forEach(fecha => {
        const date = new Date(fecha);
        const anioKey = String(date.getFullYear());
        const mesKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        const mesNombre = date.toLocaleString('es', { month: 'long', year: 'numeric' });
        const mesCapitalizado = mesNombre.charAt(0).toUpperCase() + mesNombre.slice(1);
        
        if (!anios[anioKey]) anios[anioKey] = { nombre: anioKey, meses: {}, totalPartidas: 0, totalJuegos: 0 };
        if (!anios[anioKey].meses[mesKey]) anios[anioKey].meses[mesKey] = { nombre: mesCapitalizado, dias: {}, totalPartidas: 0, totalJuegos: 0 };
        
        const partidasDelDia = groupedByDay[fecha];
        const totalJuegosDia = partidasDelDia.reduce((sum, p) => sum + (p.log?.length || 0), 0);
        
        anios[anioKey].meses[mesKey].dias[fecha] = { partidas: partidasDelDia, totalJuegos: totalJuegosDia, totalPartidas: partidasDelDia.length };
        anios[anioKey].meses[mesKey].totalPartidas += partidasDelDia.length;
        anios[anioKey].meses[mesKey].totalJuegos += totalJuegosDia;
        anios[anioKey].totalPartidas += partidasDelDia.length;
        anios[anioKey].totalJuegos += totalJuegosDia;
    });
    
    let html = '';
    
    Object.keys(anios).sort((a, b) => b.localeCompare(a)).forEach(anioKey => {
        const anioData = anios[anioKey];
        const anioId = 'anio-' + anioKey;
        
        html += `<div class="date-group" style="margin-bottom: 10px;"><div class="date-header" onclick="toggleAnio('${anioId}')" style="background: #1c1c1e; border: 1px solid var(--gold); padding: 8px 10px; border-radius: 8px;"><span style="color: var(--gold); font-weight: bold; font-size: 13px;">📅 Año ${anioKey} <span style="font-size:9px; color:var(--gray); font-weight: normal;">(${anioData.totalPartidas} partida${anioData.totalPartidas !== 1 ? 's' : ''} · ${anioData.totalJuegos} juego${anioData.totalJuegos !== 1 ? 's' : ''})</span></span><span id="${anioId}-icon">▶</span></div><div id="${anioId}" class="hist-content" style="display:none; margin-top: 5px;">`;
        
        Object.keys(anioData.meses).sort((a, b) => b.localeCompare(a)).forEach(mesKey => {
            const mes = anioData.meses[mesKey];
            const mesId = 'mes-' + mesKey.replace(/-/g, '');
            
            html += `<div class="date-group" style="margin-left: 6px;"><div class="date-header" onclick="toggleMes('${mesId}')" style="background: #2c2c2e; padding: 6px 8px; border-radius: 6px;"><span>📅 ${mes.nombre} <span style="font-size:9px; color:var(--gray);">(${mes.totalPartidas} partida${mes.totalPartidas !== 1 ? 's' : ''} · ${mes.totalJuegos} juego${mes.totalJuegos !== 1 ? 's' : ''})</span></span><span id="${mesId}-icon">▶</span></div><div id="${mesId}" class="hist-content" style="display:none; margin-left: 6px;">`;
            
            Object.keys(mes.dias).sort((a, b) => new Date(b) - new Date(a)).forEach(fecha => {
                const dia = mes.dias[fecha];
                const partidasDelDia = dia.partidas;
                const totalJuegosDia = dia.totalJuegos;
                const totalPartidasDia = dia.totalPartidas;
                
                const statsDia = {};
                partidasDelDia.forEach(partida => {
                    partida.jugadores?.forEach(j => {
                        if (!statsDia[j.n]) statsDia[j.n] = { nombre: j.n, id: j.id, img: j.img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${j.n}`, rayas: 0, juegos: 0, victorias: 0, derrotas: 0, manos: 0 };
                    });
                    partida.log?.forEach(juego => {
                        juego.gan?.forEach(g => {
                            const nombre = g.nombre || g;
                            if (statsDia[nombre]) { statsDia[nombre].rayas += juego.r || 0; statsDia[nombre].juegos++; statsDia[nombre].victorias++; }
                        });
                        juego.per?.forEach(p => {
                            const nombre = p.nombre || p;
                            if (statsDia[nombre]) { statsDia[nombre].rayas -= juego.r || 0; statsDia[nombre].juegos++; statsDia[nombre].derrotas++; }
                        });
                        if (juego.mano && statsDia[juego.mano]) statsDia[juego.mano].manos++;
                    });
                });
                
                const rankingDia = Object.values(statsDia).sort((a, b) => b.rayas - a.rayas);
                const fechaId = 'fecha-' + fecha.replace(/[^a-zA-Z0-9]/g, '');
                const diaId = mesId + '-' + fechaId;
                
                html += `<div class="date-group" style="margin-left: 6px;"><div class="date-header" onclick="toggleFecha('${diaId}')" style="background: #2c2c2e80; padding: 5px 6px;"><span>📅 ${fecha} <span style="font-size:9px; color:var(--gray);">(${totalPartidasDia} partida${totalPartidasDia !== 1 ? 's' : ''} · ${totalJuegosDia} juego${totalJuegosDia !== 1 ? 's' : ''})</span></span><span id="${diaId}-icon">▶</span></div><div id="${diaId}" class="hist-content" style="display:none; margin-left: 6px;"><div class="dia-resumen"><div class="dia-resumen-header"><span>🏆 Ranking del Día - ${fecha}</span><span>Rayas</span></div><div class="dia-ranking">${rankingDia.length > 0 ? rankingDia.map((j, idx) => `<div class="dia-ranking-row"><div class="dia-ranking-pos">${idx + 1}</div><div class="dia-ranking-avatar"><img src="${j.img}" onerror="this.src='https://api.dicebear.com/7.x/avataaars/svg?seed=${j.nombre}'"></div><div class="dia-ranking-info"><div class="dia-ranking-nombre">${escapeHtml(j.nombre)}</div><div class="dia-ranking-stats">${j.juegos}J · ${j.victorias}V · ${j.derrotas}D</div></div><div class="dia-ranking-rayas ${j.rayas >= 0 ? 'txt-pos' : 'txt-neg'}">${j.rayas >= 0 ? '+' : ''}${j.rayas}R</div></div>`).join('') : '<div class="dia-ranking-empty">No hay datos para mostrar</div>'}</div></div>`;
                
                for (let i = 0; i < partidasDelDia.length; i++) {
                    const r = partidasDelDia[i];
                    
                    html += `<div class="history-card" style="margin-top: 6px;"><div class="hist-header" onclick="toggleRonda(this)"><span><b>Ronda ${r.tipo || '?'}`;
                    if (r.tipo === '7') html += ` <span style="color:var(--gold); font-size:8px;">(Completa)</span>`;
                    html += `</b> <small style="color:var(--gray); font-size:8px;">${r.fecha || ''}</small></span><span class="ronda-icon">▼</span></div><div class="ronda-content" style="display:none;">`;
                    
                    if (r.log && r.log.length) {
                        const juegosPorRonda = {};
                        r.log.forEach(l => {
                            const ronda = l.numRonda || 1;
                            if (!juegosPorRonda[ronda]) juegosPorRonda[ronda] = [];
                            juegosPorRonda[ronda].push(l);
                        });
                        const rondasOrdenadas = Object.keys(juegosPorRonda).sort((a, b) => parseInt(a) - parseInt(b));
                        
                        rondasOrdenadas.forEach(ronda => {
                            const juegosDeRonda = juegosPorRonda[ronda];
                            html += `<div class="ronda-titulo" style="background: #2c2c2e; padding: 4px 8px; border-radius: 6px; margin-top: 6px; margin-bottom: 4px; font-size: 11px; color: var(--gold); font-weight: bold;">🎯 Ronda ${ronda}</div>`;
                            
                            juegosDeRonda.sort((a, b) => (a.j || 0) - (b.j || 0)).forEach(l => {
                                const getImg = n => players.find(p=>p.name===n)?.img || `https://api.dicebear.com/7.x/avataaars/svg?seed=${n}`;
                                const claseEspecial = l.especial ? 'especial' : '';
                                
                                html += `<div class="hist-item"><div class="hist-game-header"><span>🁠 Juego ${l.j || '?'}`;
                                if (l.especial) html += ` <span class="badge especial" style="background:var(--special); color:#fff; font-size:7px; padding:1px 3px; border-radius:6px; margin-left:3px;">⚠️ Especial</span>`;
                                html += `</span>`;
                                if (l.mano) html += `<span style="color:var(--gold); font-size:9px;">👑 ${l.mano}</span>`;
                                html += `</div><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;"><div style="display:flex;gap:3px;flex-wrap:wrap;">`;
                                if (l.gan && l.gan.length) {
                                    for (let k = 0; k < l.gan.length; k++) {
                                        const g = l.gan[k];
                                        const nombre = g.nombre || g;
                                        html += `<div class="player-chip ganador ${claseEspecial}"><img src="${getImg(nombre)}"><span>${escapeHtml(nombre)}</span></div>`;
                                    }
                                }
                                html += `</div><span class="txt-pos" style="font-size:13px;">+${l.r || 0}R</span></div><div style="display:flex;justify-content:space-between;align-items:center;"><div style="display:flex;gap:3px;flex-wrap:wrap;">`;
                                if (l.per && l.per.length) {
                                    for (let k = 0; k < l.per.length; k++) {
                                        const p = l.per[k];
                                        const nombre = p.nombre || p;
                                        html += `<div class="player-chip perdedor ${claseEspecial}"><img src="${getImg(nombre)}"><span>${escapeHtml(nombre)}</span></div>`;
                                    }
                                }
                                html += `</div><span class="txt-neg" style="font-size:13px;">-${l.r || 0}R</span></div><div style="display:flex;justify-content:space-between;margin-top:3px;font-size:8px;color:var(--gray);"><span>🏆 ${l.ptsW || 0} pts</span><span>🎯 ${l.ptsL || 0} pts</span></div>`;
                                if (l.resting && l.resting.length) {
                                    html += `<div style="margin-top:3px;font-size:8px;color:var(--gray);background:#2c2c2e;padding:2px 5px;border-radius:5px;">⏳ Descanso: ${l.resting.map(i => { if (typeof i === 'object') return i.n || i.nombre || ''; return i; }).filter(n => n).join(' & ')}</div>`;
                                }
                                html += `</div>`;
                            });
                        });
                    } else {
                        html += '<div class="hist-item">No hay juegos en esta ronda</div>';
                    }
                    
                    html += `</div></div>`;
                }
                
                html += `</div></div>`;
            });
            html += `</div></div>`;
        });
        html += `</div></div>`;
    });
    
    document.getElementById('history-list').innerHTML = html;
}

function toggleAnio(anioId) {
    const anioDiv = document.getElementById(anioId);
    const icon = document.getElementById(anioId + '-icon');
    if (anioDiv) {
        if (anioDiv.style.display === 'none' || anioDiv.style.display === '') {
            anioDiv.style.display = 'block';
            if (icon) icon.innerHTML = '▼';
        } else {
            anioDiv.style.display = 'none';
            if (icon) icon.innerHTML = '▶';
        }
    }
}

function toggleMes(mesId) {
    const mesDiv = document.getElementById(mesId);
    const icon = document.getElementById(mesId + '-icon');
    if (mesDiv) {
        if (mesDiv.style.display === 'none' || mesDiv.style.display === '') {
            mesDiv.style.display = 'block';
            if (icon) icon.innerHTML = '▼';
        } else {
            mesDiv.style.display = 'none';
            if (icon) icon.innerHTML = '▶';
        }
    }
}

function toggleFecha(fechaId) {
    const fechaDiv = document.getElementById(fechaId);
    const icon = document.getElementById(fechaId + '-icon');
    if (fechaDiv) {
        if (fechaDiv.style.display === 'none' || fechaDiv.style.display === '') {
            fechaDiv.style.display = 'block';
            if (icon) icon.innerHTML = '▼';
        } else {
            fechaDiv.style.display = 'none';
            if (icon) icon.innerHTML = '▶';
        }
    }
}

function toggleRonda(headerElement) {
    let content = headerElement.nextElementSibling;
    while (content && !content.classList.contains('ronda-content')) {
        content = content.nextElementSibling;
    }
    if (content) {
        const icon = headerElement.querySelector('.ronda-icon');
        if (content.style.display === 'none' || content.style.display === '') {
            content.style.display = 'block';
            if (icon) icon.innerHTML = '▲';
        } else {
            content.style.display = 'none';
            if (icon) icon.innerHTML = '▼';
        }
    }
}

// ============================================
// EXPORTACIÓN Y UTILIDADES
// ============================================

function exportRankingCSV() {
    const rows = [['Posición', 'Nombre', 'Rayas Totales', 'Juegos Jugados']];
    const ranking = window._rankingData?.ranking || [];
    ranking.forEach((j, i) => rows.push([i + 1, j.name, j.rayas_totales, j.total_juegos || 0]));
    descargarCSV(rows, 'ranking.csv');
}
function exportHistoryCSV() {
    if (!db || !db.length) { showMessage('error', 'No hay historial para exportar'); return; }
    const rows = [['ID Partida', 'Fecha', 'Tipo Ronda', 'Estado', 'Total Juegos']];
    db.forEach(p => rows.push([p.id, p.fecha, p.tipo, p.estado, p.total_juegos || (p.log ? p.log.length : 0)]));
    descargarCSV(rows, 'historial.csv');
}
function exportParejasCSV() {
    if (!parejasData || !parejasData.parejas || parejasData.parejas.length === 0) { showMessage('error', 'No hay datos de parejas'); return; }
    const rows = [['Jugador 1', 'Jugador 2', 'Jugadas', 'Victorias', 'Derrotas', 'Rayas+', 'Rayas-', 'Diferencia', '% Victorias']];
    parejasData.parejas.forEach(p => rows.push([p.jugador1_nombre, p.jugador2_nombre, p.veces_jugadas, p.victorias, p.derrotas, p.rayas_ganadas, p.rayas_perdidas, p.diferencia, p.porcentaje_victorias]));
    descargarCSV(rows, 'estadisticas_parejas.csv');
}
function descargarCSV(rows, nombreArchivo) {
    const csvContent = rows.map(e => e.map(cell => `"${cell}"`).join(',')).join('\n');
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = nombreArchivo;
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    showMessage('success', 'Archivo exportado');
}

async function finalizarDia() {
    if (!confirm('¿Finalizar el día actual?')) return;
    showLoading(true);
    try {
        const res = await apiRequest('finalizar_dia.php', 'POST', { grupo_id: grupoActual.id });
        if (res.success) { showMessage('success', 'Día finalizado'); await loadHistory(); await renderRanking(); await renderStats(); await loadParejasStats(); }
        else showMessage('error', res.error || 'Error');
    } catch (e) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

async function resetHistory() {
    if (!confirm('⚠️ ¿Borrar TODOS los datos históricos?')) return;
    if (!confirm('⚠️ CONFIRMACIÓN FINAL: ¿Estás seguro?')) return;
    showLoading(true);
    try {
        const res = await apiRequest('reset_history.php', 'POST', { grupo_id: grupoActual.id });
        if (res.success) { showMessage('success', 'Historial borrado'); await loadHistory(); await renderRanking(); await renderStats(); await loadParejasStats(); }
        else showMessage('error', res.error || 'Error');
    } catch (e) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

async function abrirLimpiarPartidas() {
    if (!grupoActual) return;
    showLoading(true);
    try {
        const res = await apiRequest(`limpiar_partidas_vacias.php?grupo_id=${grupoActual.id}&action=list&simular=true`);
        if (!res.success) { showMessage('error', res.error || 'Error'); return; }
        const modal = document.createElement('div');
        modal.className = 'overlay';
        modal.id = 'modal-limpiar-partidas';
        modal.style.display = 'flex';
        let contenido = res.total_encontradas === 0 ? `<div style="text-align:center; padding: 20px;"><h3 style="color:var(--success);">🎉 ¡Todo limpio!</h3><p style="color:var(--gray); font-size: 13px;">No hay partidas vacías.</p></div>` : `
            <div style="margin-bottom: 15px;">
                <p style="font-size: 12px;">Se encontraron <strong style="color:var(--warning);">${res.total_encontradas}</strong> partidas sin juegos.</p>
                <div style="max-height: 250px; overflow-y: auto; border: 1px solid #333; border-radius: 8px;">
                    <table style="width:100%; border-collapse: collapse; font-size: 11px;">
                        <thead style="background: #2c2c2e; position: sticky; top: 0;"><tr><th style="padding: 8px; text-align: left; color: var(--gold);">ID</th><th style="padding: 8px; text-align: left; color: var(--gold);">Ronda</th><th style="padding: 8px; text-align: left; color: var(--gold);">Fecha</th><th style="padding: 8px; text-align: left; color: var(--gold);">Estado</th></tr></thead>
                        <tbody>${res.partidas.map(p => `<tr style="border-bottom: 1px solid #333;"><td style="padding: 8px;">#${p.id}</td><td style="padding: 8px;">Tipo ${p.tipo_ronda}</td><td style="padding: 8px;">${p.fecha_inicio}</td><td style="padding: 8px;">${p.estado}</td></tr>`).join('')}</tbody>
                    </table>
                </div>
            </div>
            <div style="display:flex; gap:10px; margin-top: 15px;">
                <button onclick="cerrarModalLimpiar()" style="flex:1; background:#444; color:#fff; padding:10px; border-radius:8px;">Cancelar</button>
                <button onclick="ejecutarLimpiezaPartidas()" style="flex:2; background:var(--danger); color:#fff; padding:10px; border-radius:8px; font-weight:bold;">🗑️ Eliminar ${res.total_encontradas} partidas</button>
            </div>`;
        modal.innerHTML = `<div class="overlay-container"><div class="card" style="max-width: 500px;"><div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 15px;"><h3 style="color:var(--gold); margin:0; font-size:16px;">🧹 Limpiar Partidas Vacías</h3><button onclick="cerrarModalLimpiar()" style="background:#444; color:#fff; border:none; border-radius:20px; padding:4px 10px; cursor:pointer;">✖</button></div>${contenido}</div></div>`;
        document.body.appendChild(modal);
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

function cerrarModalLimpiar() { const m = document.getElementById('modal-limpiar-partidas'); if (m) m.remove(); }

async function ejecutarLimpiezaPartidas() {
    if (!grupoActual) return;
    if (!confirm('⚠️ ¿Eliminar estas partidas vacías?')) return;
    showLoading(true);
    try {
        const res = await apiRequest(`limpiar_partidas_vacias.php?grupo_id=${grupoActual.id}&action=delete&simular=false`);
        if (res.success) {
            cerrarModalLimpiar();
            showMessage('success', `✅ Se eliminaron ${res.eliminadas} partidas vacías`);
            await loadHistory(); await renderStats(); await renderRanking(); await loadParejasStats();
        } else showMessage('error', res.error || 'Error');
    } catch (error) { showMessage('error', 'Error de conexión'); }
    finally { showLoading(false); }
}

// ============================================
// INICIALIZACIÓN
// ============================================

async function init() {
    try {
        const res = await apiRequest('verificar_sesion.php');
        if (res.success && res.usuario) {
            usuarioActual = res.usuario;
            grupoActual = res.usuario.grupo;
            jugadorActual = res.usuario.jugador;
            esAdmin = res.usuario.rol === 'admin';

            if (res.usuario.debe_cambiar_password) {
                mostrarPantallaCambioObligatorio();
                return;
            }

            actualizarCabeceraGrupo();
            aplicarPermisosPorRol();
            document.getElementById('screen-login').style.display = 'none';
            document.getElementById('screen-setup').style.display = 'block';
            await loadPlayers();
            await loadHistory();
            await renderRanking();
            await renderStats();
            await loadParejasStats();
            createSelectors();
        }
    } catch (error) { console.log('No hay sesión activa'); }
    createSelectors();
}

init();

// Registrar Service Worker
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/multrigrupos/sw.js')
        .then(registration => console.log('Service Worker registrado:', registration.scope))
        .catch(error => console.log('Error Service Worker:', error));
}