<?php
// api/actualizar_grupo.php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/config.php';
session_start();

function jsonOut($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data);
    exit;
}

if (empty($_SESSION['usuario_id']) || ($_SESSION['rol'] ?? '') !== 'admin') {
    jsonOut(['success' => false, 'error' => 'No autorizado'], 403);
}

$data = json_decode(file_get_contents('php://input'), true);
if (!$data) jsonOut(['success' => false, 'error' => 'Datos inválidos'], 400);

$grupoId      = (int)($data['id'] ?? 0);
$nombre       = trim($data['nombre'] ?? '');
$descripcion  = trim($data['descripcion'] ?? '');
$logoUrl      = $data['logo_url'] ?? '';
$lidGroupWa   = trim($data['lid_group_wa'] ?? '');

if (!$grupoId || $nombre === '') {
    jsonOut(['success' => false, 'error' => 'ID y nombre son requeridos']);
}

// Verificar que el grupo pertenece a la sesión
$grupoSesion = (int)($_SESSION['grupo_id'] ?? 0);
if ($grupoId !== $grupoSesion) {
    jsonOut(['success' => false, 'error' => 'No puedes editar otro grupo'], 403);
}

try {
    $stmt = $pdo->prepare("
        UPDATE grupos
        SET nombre = :nombre,
            descripcion = :descripcion,
            logo_url = :logo,
            lid_group_wa = :lid
        WHERE id = :id
    ");
    $stmt->execute([
        ':nombre'      => $nombre,
        ':descripcion' => $descripcion,
        ':logo'        => $logoUrl,
        ':lid'         => $lidGroupWa,
        ':id'          => $grupoId
    ]);

    jsonOut([
        'success' => true,
        'message' => 'Grupo actualizado correctamente'
    ]);

} catch (Exception $e) {
    error_log("Error en actualizar_grupo.php: " . $e->getMessage());
    jsonOut(['success' => false, 'error' => 'Error interno del servidor'], 500);
}