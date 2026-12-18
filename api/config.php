<?php
// ============================================
// CONFIGURACIÓN
// ============================================

$host = 'multigrupos';
$dbname = 'multigrupos';
$username = 'domino_app';
$password = 'domino_pwd';

date_default_timezone_set('America/Mexico_City');

try {
    $pdo = new PDO("mysql:host=$host;dbname=$dbname;charset=utf8mb4", $username, $password);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
} catch(PDOException $e) {
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'error' => 'Error de conexión: ' . $e->getMessage()]);
    exit;
}

// ============================================
// HELPER DE EMAIL (PHPMailer + Gmail SMTP)
// ============================================

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception;

$__phpmailerBase = __DIR__ . '/PHPMailer/src/';
if (!file_exists($__phpmailerBase . 'PHPMailer.php')) {
    error_log('[config] ⚠️ PHPMailer no encontrado en ' . $__phpmailerBase);
} else {
    require_once $__phpmailerBase . 'PHPMailer.php';
    require_once $__phpmailerBase . 'SMTP.php';
    require_once $__phpmailerBase . 'Exception.php';
}

// ============================================
// CONFIGURACIÓN SMTP (única fuente de verdad)
// ============================================

$__mailConfig = [
    'host'      => 'smtp.gmail.com',
    'port'      => 587,
    'auth'      => true,
    'user'      => 'domino.cazaypesca@gmail.com',
    'pass'      => 'omgw rblr fzsx wele', // ⚠️ App Password de Gmail
    'secure'    => 'tls',
    'from'      => 'domino.cazaypesca@gmail.com',
    'from_name' => 'Domino Master 9.3',
];

/**
 * Envía un email por SMTP usando PHPMailer.
 *
 * @param string $to       Destinatario
 * @param string $toName   Nombre del destinatario
 * @param string $subject  Asunto
 * @param string $body     Cuerpo del mensaje
 * @param bool   $isHTML   true si el body es HTML (default: false = texto plano)
 * @return bool            true si se envió, false si falló
 */
function enviarEmailSMTP($to, $toName, $subject, $body, $isHTML = false) {
    global $__mailConfig;

    if (empty($to) || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
        error_log("[mailer] email inválido o vacío: '$to'");
        return false;
    }

    if (!class_exists('PHPMailer\\PHPMailer\\PHPMailer')) {
        error_log("[mailer] ❌ PHPMailer no está cargado. Verifica la ruta en config.php");
        return false;
    }

    try {
        $mail = new PHPMailer(true);

        $mail->isSMTP();
        $mail->Host       = $__mailConfig['host'];
        $mail->SMTPAuth   = (bool)$__mailConfig['auth'];
        $mail->Username   = $__mailConfig['user'];
        $mail->Password   = $__mailConfig['pass'];
        $mail->SMTPSecure = $__mailConfig['secure'];
        $mail->Port       = (int)$__mailConfig['port'];
        $mail->CharSet    = 'UTF-8';
        $mail->SMTPDebug  = 0;

        $mail->setFrom($__mailConfig['from'], $__mailConfig['from_name']);
        $mail->addAddress($to, $toName);

        $mail->isHTML($isHTML);
        $mail->Subject = $subject;
        $mail->Body    = $body;

        if ($isHTML) {
            // AltBody: versión texto plano para clientes que no renderizan HTML
            $altBody = strip_tags(str_replace(['<br>', '<br/>', '<br />', '</p>', '</tr>', '</div>'], "\n", $body));
            $altBody = html_entity_decode($altBody, ENT_QUOTES, 'UTF-8');
            $altBody = preg_replace("/\n{3,}/", "\n\n", $altBody);
            $mail->AltBody = trim($altBody);
        }

        $mail->send();
        error_log("[mailer] ✅ enviado a $to (HTML=" . ($isHTML ? 'sí' : 'no') . ")");
        return true;
    } catch (Exception $e) {
        error_log("[mailer] ❌ error a $to: " . $mail->ErrorInfo);
        return false;
    }
}