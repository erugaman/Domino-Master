<?php
// api/verificar_sesion.php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/config.php';
session_start();

if (empty($_SESSION['usuario_id'])) {
    echo json_encode(['success' => false, 'error' => 'Sin sesión activa']);
    exit;
}

try {
    $stmt = $pdo->prepare("
        SELECT 
            u.id, u.username, u.rol, u.activo, u.jugador_id, u.grupo_id,
            u.debe_cambiar_password,
            g.nombre AS grupo_nombre,
            g.descripcion AS grupo_descripcion,
            g.logo_url AS grupo_logo,
            g.lid_group_wa AS grupo_lid_wa,
            j.nombre AS jugador_nombre,
            j.email AS jugador_email,
            j.img AS jugador_img
        FROM usuarios u
        INNER JOIN grupos g ON g.id = u.grupo_id
        LEFT JOIN jugadores j ON j.id = u.jugador_id AND j.grupo_id = g.id
        WHERE u.id = :id
        LIMIT 1
    ");
    $stmt->execute([':id' => $_SESSION['usuario_id']]);
    $u = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$u) {
        session_destroy();
        echo json_encode(['success' => false, 'error' => 'Usuario no encontrado']);
        exit;
    }

    if ((int)$u['activo'] !== 1) {
        session_destroy();
        echo json_encode(['success' => false, 'error' => 'Usuario desactivado']);
        exit;
    }

    echo json_encode([
        'success' => true,
        'usuario' => [
            'id'                    => (int)$u['id'],
            'username'              => htmlspecialchars($u['username'], ENT_QUOTES, 'UTF-8'),
            'rol'                   => $u['rol'],
            'debe_cambiar_password' => (bool)$u['debe_cambiar_password'],
            'grupo' => [
                'id'           => (int)$u['grupo_id'],
                'nombre'       => htmlspecialchars($u['grupo_nombre'], ENT_QUOTES, 'UTF-8'),
                'descripcion'  => htmlspecialchars($u['grupo_descripcion'] ?? '', ENT_QUOTES, 'UTF-8'),
                'logo'         => $u['grupo_logo'],
                'lid_group_wa' => $u['grupo_lid_wa'] ?? ''
            ],
            'jugador' => [
                'id'     => (int)$u['jugador_id'],
                'nombre' => htmlspecialchars($u['jugador_nombre'] ?? '', ENT_QUOTES, 'UTF-8'),
                'email'  => htmlspecialchars($u['jugador_email'] ?? '', ENT_QUOTES, 'UTF-8'),
                'img'    => $u['jugador_img'] ?? "https://api.dicebear.com/7.x/avataaars/svg?seed=" . urlencode($u['username'])
            ]
        ]
    ]);

} catch (Exception $e) {
    error_log("Error en verificar_sesion.php: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'Error al verificar sesión']);
}