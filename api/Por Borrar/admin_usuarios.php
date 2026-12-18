<?php
// api/admin_usuarios.php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/config.php'; // ← helper incluido aquí
session_start();

define('FORZAR_CAMBIO_PASS_AL_CREAR', false);

function jsonOut($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data);
    exit;
}

function requireAdmin() {
    if (empty($_SESSION['usuario_id']) || ($_SESSION['rol'] ?? '') !== 'admin') {
        jsonOut(['success' => false, 'error' => 'No autorizado'], 403);
    }
}

function enviarEmailAviso($to, $nombre, $username, $password, $motivo = 'reset') {
    if (empty($to) || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
        error_log("[admin_usuarios] email inválido o vacío: '$to'");
        return false;
    }

    if ($motivo === 'reset') {
        $subjectTxt = 'Tu contraseña fue restablecida - Domino Master 9.3';
        $body  = "Hola {$nombre},\n\n";
        $body .= "Un administrador ha restablecido tu contraseña en Domino Master 9.3.\n\n";
        $body .= "Usuario: {$username}\n";
        $body .= "Nueva contraseña: {$password}\n\n";
        $body .= "Al ingresar deberás cambiarla por seguridad.\n\n";
        $body .= "— Domino Master 9.3";
    } else {
        $subjectTxt = 'Tu cuenta fue creada - Domino Master 9.3';
        $body  = "Hola {$nombre},\n\n";
        $body .= "Se ha creado una cuenta para ti en Domino Master 9.3.\n\n";
        $body .= "Usuario: {$username}\n";
        $body .= "Contraseña: {$password}\n\n";
        $body .= "Te recomendamos cambiarla al ingresar.\n\n";
        $body .= "— Domino Master 9.3";
    }

    return enviarEmailSMTP($to, $nombre, $subjectTxt, $body);
}

requireAdmin();

$method = $_SERVER['REQUEST_METHOD'];

try {
    if ($method === 'GET') {
        $grupoId = (int)($_SESSION['grupo_id'] ?? 0);
        if (!$grupoId) jsonOut(['success' => false, 'error' => 'Grupo no definido'], 400);

        $stmt = $pdo->prepare("
            SELECT 
                u.id, u.username, u.rol, u.activo, u.jugador_id,
                j.nombre AS jugador_nombre,
                j.email AS jugador_email,
                j.img AS jugador_avatar
            FROM usuarios u
            LEFT JOIN jugadores j ON j.id = u.jugador_id AND j.grupo_id = u.grupo_id
            WHERE u.grupo_id = :grupo_id
            ORDER BY u.rol DESC, u.username ASC
        ");
        $stmt->execute([':grupo_id' => $grupoId]);
        $usuarios = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $stmt = $pdo->prepare("
            SELECT j.id, j.nombre, j.img
            FROM jugadores j
            LEFT JOIN usuarios u ON u.jugador_id = j.id
            WHERE j.grupo_id = :grupo_id AND u.id IS NULL
            ORDER BY j.nombre ASC
        ");
        $stmt->execute([':grupo_id' => $grupoId]);
        $jugadoresDisponibles = $stmt->fetchAll(PDO::FETCH_ASSOC);

        jsonOut([
            'success' => true,
            'usuarios' => $usuarios,
            'jugadores_disponibles' => $jugadoresDisponibles
        ]);
    }

    if ($method === 'POST') {
        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data) jsonOut(['success' => false, 'error' => 'Datos inválidos'], 400);

        $accion = $data['accion'] ?? '';
        $grupoId = (int)($_SESSION['grupo_id'] ?? 0);

        if ($accion === 'crear') {
            $jugadorId = (int)($data['jugador_id'] ?? 0);
            $username  = trim($data['username'] ?? '');
            $password  = $data['password'] ?? '';
            $rol       = $data['rol'] ?? 'user';

            if (!$jugadorId || $username === '' || strlen($password) < 4) {
                jsonOut(['success' => false, 'error' => 'Datos incompletos o inválidos']);
            }
            if (!in_array($rol, ['user', 'admin'], true)) {
                jsonOut(['success' => false, 'error' => 'Rol inválido']);
            }

            $stmt = $pdo->prepare("SELECT id, nombre, email FROM jugadores WHERE id = :id AND grupo_id = :g");
            $stmt->execute([':id' => $jugadorId, ':g' => $grupoId]);
            $jugador = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$jugador) jsonOut(['success' => false, 'error' => 'Jugador no válido para este grupo']);

            $stmt = $pdo->prepare("SELECT id FROM usuarios WHERE jugador_id = :jid");
            $stmt->execute([':jid' => $jugadorId]);
            if ($stmt->fetch()) jsonOut(['success' => false, 'error' => 'Este jugador ya tiene un usuario']);

            $stmt = $pdo->prepare("SELECT id FROM usuarios WHERE username = :u");
            $stmt->execute([':u' => $username]);
            if ($stmt->fetch()) jsonOut(['success' => false, 'error' => 'Nombre de usuario ya existe']);

            $hash = password_hash($password, PASSWORD_DEFAULT);
            $flag = FORZAR_CAMBIO_PASS_AL_CREAR ? 1 : 0;

            $stmt = $pdo->prepare("
                INSERT INTO usuarios (jugador_id, grupo_id, username, password, rol, activo, debe_cambiar_password)
                VALUES (:jid, :gid, :user, :pass, :rol, 1, :flag)
            ");
            $stmt->execute([
                ':jid'  => $jugadorId,
                ':gid'  => $grupoId,
                ':user' => $username,
                ':pass' => $hash,
                ':rol'  => $rol,
                ':flag' => $flag
            ]);
            $nuevoId = (int)$pdo->lastInsertId();

            $emailEnviado = enviarEmailAviso(
                $jugador['email'] ?? '',
                $jugador['nombre'] ?? '',
                $username,
                $password,
                'crear'
            );

            jsonOut([
                'success' => true,
                'usuario_id' => $nuevoId,
                'message' => 'Usuario creado' . ($emailEnviado ? ' y email enviado' : ' (sin email o fallo de envío)'),
                'email_enviado' => (bool)$emailEnviado
            ]);
        }

        if ($accion === 'cambiar_password') {
            $usuarioId = (int)($data['usuario_id'] ?? 0);
            $nuevaPass = $data['nueva_password'] ?? '';

            if (!$usuarioId || strlen($nuevaPass) < 4) {
                jsonOut(['success' => false, 'error' => 'Datos inválidos (mínimo 4 caracteres)']);
            }

            $stmt = $pdo->prepare("
                SELECT u.id, u.username, j.nombre, j.email
                FROM usuarios u
                LEFT JOIN jugadores j ON j.id = u.jugador_id
                WHERE u.id = :id AND u.grupo_id = :g
            ");
            $stmt->execute([':id' => $usuarioId, ':g' => $grupoId]);
            $user = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$user) jsonOut(['success' => false, 'error' => 'Usuario no encontrado en tu grupo']);

            $hash = password_hash($nuevaPass, PASSWORD_DEFAULT);

            $stmt = $pdo->prepare("
                UPDATE usuarios
                SET password = :pass, debe_cambiar_password = 1
                WHERE id = :id
            ");
            $stmt->execute([':pass' => $hash, ':id' => $usuarioId]);

            $emailEnviado = enviarEmailAviso(
                $user['email'] ?? '',
                $user['nombre'] ?? '',
                $user['username'],
                $nuevaPass,
                'reset'
            );

            jsonOut([
                'success' => true,
                'message' => 'Contraseña cambiada' . ($emailEnviado ? ' y email enviado' : ' (sin email o fallo de envío)'),
                'email_enviado' => (bool)$emailEnviado
            ]);
        }

        if ($accion === 'cambiar_rol') {
            $usuarioId = (int)($data['usuario_id'] ?? 0);
            $rol       = $data['rol'] ?? '';

            if (!$usuarioId || !in_array($rol, ['user', 'admin'], true)) {
                jsonOut(['success' => false, 'error' => 'Datos inválidos']);
            }

            $yoId = (int)($_SESSION['usuario_id'] ?? 0);
            if ($usuarioId === $yoId && $rol !== 'admin') {
                $stmt = $pdo->prepare("SELECT COUNT(*) FROM usuarios WHERE grupo_id = :g AND rol = 'admin' AND activo = 1");
                $stmt->execute([':g' => $grupoId]);
                if ((int)$stmt->fetchColumn() <= 1) {
                    jsonOut(['success' => false, 'error' => 'No puedes quitarte el rol: eres el único admin']);
                }
            }

            $stmt = $pdo->prepare("SELECT id FROM usuarios WHERE id = :id AND grupo_id = :g");
            $stmt->execute([':id' => $usuarioId, ':g' => $grupoId]);
            if (!$stmt->fetch()) jsonOut(['success' => false, 'error' => 'Usuario no encontrado en tu grupo']);

            $stmt = $pdo->prepare("UPDATE usuarios SET rol = :rol WHERE id = :id");
            $stmt->execute([':rol' => $rol, ':id' => $usuarioId]);

            jsonOut(['success' => true, 'message' => 'Rol actualizado']);
        }

        jsonOut(['success' => false, 'error' => 'Acción no reconocida'], 400);
    }

    if ($method === 'DELETE') {
        $data = json_decode(file_get_contents('php://input'), true);
        $usuarioId = (int)($data['usuario_id'] ?? 0);
        $grupoId = (int)($_SESSION['grupo_id'] ?? 0);

        if (!$usuarioId) jsonOut(['success' => false, 'error' => 'ID inválido']);

        $yoId = (int)($_SESSION['usuario_id'] ?? 0);
        if ($usuarioId === $yoId) {
            jsonOut(['success' => false, 'error' => 'No puedes desactivar tu propio usuario']);
        }

        $stmt = $pdo->prepare("SELECT id FROM usuarios WHERE id = :id AND grupo_id = :g");
        $stmt->execute([':id' => $usuarioId, ':g' => $grupoId]);
        if (!$stmt->fetch()) jsonOut(['success' => false, 'error' => 'Usuario no encontrado en tu grupo']);

        $stmt = $pdo->prepare("UPDATE usuarios SET activo = 0 WHERE id = :id");
        $stmt->execute([':id' => $usuarioId]);

        jsonOut(['success' => true, 'message' => 'Usuario desactivado']);
    }

    jsonOut(['success' => false, 'error' => 'Método no permitido'], 405);
} catch (Exception $e) {
    error_log("Error en admin_usuarios.php: " . $e->getMessage());
    jsonOut(['success' => false, 'error' => 'Error interno del servidor'], 500);
}