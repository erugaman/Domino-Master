<?php
// api/cambiar_password.php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/config.php'; // ← helper incluido aquí
session_start();

function jsonOut($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data);
    exit;
}

if (empty($_SESSION['usuario_id'])) {
    jsonOut(['success' => false, 'error' => 'No autorizado'], 403);
}

$data = json_decode(file_get_contents('php://input'), true);
if (!$data) jsonOut(['success' => false, 'error' => 'Datos inválidos'], 400);

$nuevaPass = trim($data['nueva_password'] ?? '');
if (strlen($nuevaPass) < 4) {
    jsonOut(['success' => false, 'error' => 'La contraseña debe tener al menos 4 caracteres']);
}

$hash = password_hash($nuevaPass, PASSWORD_DEFAULT);

if (!password_verify($nuevaPass, $hash)) {
    error_log('[cambiar_password] ❌ ERROR: password_verify falló');
    jsonOut(['success' => false, 'error' => 'Error interno al procesar la contraseña'], 500);
}

try {
    // MODO 1: usuario cambia su propia contraseña
    if (!empty($data['usuario_id'])) {
        $usuarioId = (int)$data['usuario_id'];
        $yoId = (int)$_SESSION['usuario_id'];
        $soyAdmin = (($_SESSION['rol'] ?? '') === 'admin');

        if ($usuarioId !== $yoId && !$soyAdmin) {
            jsonOut(['success' => false, 'error' => 'Sin permiso para cambiar esa contraseña'], 403);
        }

        if ($soyAdmin && $usuarioId !== $yoId) {
            $grupoId = (int)($_SESSION['grupo_id'] ?? 0);
            $stmt = $pdo->prepare("SELECT id FROM usuarios WHERE id = :id AND grupo_id = :g");
            $stmt->execute([':id' => $usuarioId, ':g' => $grupoId]);
            if (!$stmt->fetch()) {
                jsonOut(['success' => false, 'error' => 'Usuario no encontrado en tu grupo'], 404);
            }
        }

        $stmt = $pdo->prepare("
            UPDATE usuarios
            SET password = :hash, debe_cambiar_password = 0
            WHERE id = :id
        ");
        $stmt->execute([':hash' => $hash, ':id' => $usuarioId]);
        error_log("[cambiar_password] usuario_id=$usuarioId rowCount=" . $stmt->rowCount());

        jsonOut(['success' => true, 'message' => 'Contraseña actualizada correctamente']);
    }

    // MODO 2: admin resetea la contraseña de un jugador
    if (!empty($data['jugador_id'])) {
        $soyAdmin = (($_SESSION['rol'] ?? '') === 'admin');
        if (!$soyAdmin) {
            jsonOut(['success' => false, 'error' => 'Solo administradores pueden resetear por jugador'], 403);
        }

        $jugadorId = (int)$data['jugador_id'];
        $grupoId = (int)($_SESSION['grupo_id'] ?? 0);

        $stmt = $pdo->prepare("
            SELECT u.id AS usuario_id, u.username, j.nombre, j.email
            FROM usuarios u
            INNER JOIN jugadores j ON j.id = u.jugador_id
            WHERE u.jugador_id = :jid AND u.grupo_id = :g
            LIMIT 1
        ");
        $stmt->execute([':jid' => $jugadorId, ':g' => $grupoId]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$user) {
            jsonOut(['success' => false, 'error' => 'Este jugador no tiene un usuario asociado'], 404);
        }

        $stmt = $pdo->prepare("
            UPDATE usuarios
            SET password = :hash, debe_cambiar_password = 1
            WHERE id = :id
        ");
        $stmt->execute([':hash' => $hash, ':id' => $user['usuario_id']]);
        error_log("[cambiar_password] (admin x jugador) usuario_id={$user['usuario_id']} rowCount=" . $stmt->rowCount());

        $emailEnviado = false;
        if (!empty($user['email'])) {
            $subjectTxt = 'Tu contraseña fue restablecida - Domino Master 9.3';
            $body  = "Hola {$user['nombre']},\n\n";
            $body .= "Un administrador ha restablecido tu contraseña en Domino Master 9.3.\n\n";
            $body .= "Usuario: {$user['username']}\n";
            $body .= "Nueva contraseña: {$nuevaPass}\n\n";
            $body .= "Al ingresar deberás cambiarla por seguridad.\n\n";
            $body .= "— Domino Master 9.3";

            $emailEnviado = enviarEmailSMTP($user['email'], $user['nombre'], $subjectTxt, $body);
            error_log("[cambiar_password] email a {$user['email']} → " . var_export($emailEnviado, true));
        }

        jsonOut([
            'success' => true,
            'message' => 'Contraseña reseteada' . ($emailEnviado ? ' y email enviado' : ' (sin email o fallo de envío)'),
            'email_enviado' => (bool)$emailEnviado
        ]);
    }

    jsonOut(['success' => false, 'error' => 'Falta usuario_id o jugador_id'], 400);
} catch (Exception $e) {
    error_log("Error en cambiar_password.php: " . $e->getMessage());
    jsonOut(['success' => false, 'error' => 'Error interno del servidor'], 500);
}