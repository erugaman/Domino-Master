<?php
// api/recuperar_password.php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/config.php'; // ← helper incluido aquí

$respuesta = ['success' => true, 'message' => 'Si el email está registrado, recibirás instrucciones.'];

$data = json_decode(file_get_contents('php://input'), true);
$email = trim(strtolower($data['email'] ?? ''));

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    echo json_encode($respuesta);
    exit;
}

try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS recuperacion_intentos (
        id INT AUTO_INCREMENT PRIMARY KEY,
        email VARCHAR(150) NOT NULL,
        ip VARCHAR(45) NOT NULL,
        creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_email_fecha (email, creado)
    )");

    $ip = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM recuperacion_intentos
                           WHERE email = :email AND creado > (NOW() - INTERVAL 1 HOUR)");
    $stmt->execute([':email' => $email]);
    if ((int)$stmt->fetchColumn() >= 3) {
        echo json_encode($respuesta);
        exit;
    }
    $pdo->prepare("INSERT INTO recuperacion_intentos (email, ip) VALUES (:email, :ip)")
        ->execute([':email' => $email, ':ip' => $ip]);
} catch (Exception $e) {
    error_log('Rate limit error: ' . $e->getMessage());
}

try {
    $stmt = $pdo->prepare("
        SELECT 
            u.id AS usuario_id,
            u.username,
            u.rol,
            j.nombre AS jugador_nombre,
            j.email,
            g.nombre AS grupo_nombre
        FROM usuarios u
        INNER JOIN jugadores j ON j.id = u.jugador_id
        INNER JOIN grupos g ON g.id = u.grupo_id
        WHERE LOWER(j.email) = :email AND u.activo = 1
        LIMIT 1
    ");
    $stmt->execute([':email' => $email]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($user) {
        $tempPass = 'DM-' . random_int(1000, 9999);
        $hash = trim(password_hash($tempPass, PASSWORD_DEFAULT));

        if (!password_verify($tempPass, $hash)) {
            error_log('[recuperar] ❌ ERROR CRÍTICO: password_verify falló');
            echo json_encode($respuesta);
            exit;
        }

        $idNumerico = (int)$user['usuario_id'];

        $upd = $pdo->prepare("
            UPDATE usuarios
            SET password = :hash, debe_cambiar_password = 1
            WHERE id = :id
        ");
        $upd->execute([':hash' => $hash, ':id' => $idNumerico]);
        error_log("[recuperar] usuario_id=$idNumerico rowCount=" . $upd->rowCount());

        $subjectTxt = 'Domino Master 9.3 - Recuperación de acceso';
        $body  = "Hola {$user['jugador_nombre']},\n\n";
        $body .= "Recibimos una solicitud para recuperar el acceso a tu cuenta en Domino Master 9.3";
        $body .= " (grupo: {$user['grupo_nombre']}).\n\n";
        $body .= "Usuario: {$user['username']}\n";
        $body .= "Contraseña temporal: {$tempPass}\n\n";
        $body .= "Ingresa con estas credenciales. Por seguridad, el sistema te pedirá que cambies la contraseña al entrar.\n\n";
        $body .= "Si no solicitaste esto, ignora este correo.\n\n";
        $body .= "— Domino Master 9.3";

        $mailOk = enviarEmailSMTP($user['email'], $user['jugador_nombre'], $subjectTxt, $body);
        error_log("[recuperar] email a {$user['email']} → " . var_export($mailOk, true));
    }

    echo json_encode($respuesta);
} catch (Exception $e) {
    error_log('Error recuperar_password: ' . $e->getMessage());
    echo json_encode($respuesta);
}