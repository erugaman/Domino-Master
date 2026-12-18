<?php
// api/get_player_evolution.php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/auth.php';

$grupoId = verificarAutenticacion();
if (!$grupoId) exit;

$jugadorId = isset($_GET['jugador_id']) ? (int)$_GET['jugador_id'] : 0;
if (!$jugadorId) {
    echo json_encode(['success' => false, 'error' => 'Falta el ID del jugador']);
    exit;
}

try {
    $stmt = $pdo->prepare("
        SELECT 
            DATE(p.fecha_inicio) as fecha,
            j.rayas,
            j.ganador,
            j.equipo_a_jugador1, j.equipo_a_jugador2,
            j.equipo_b_jugador1, j.equipo_b_jugador2
        FROM juegos j
        INNER JOIN partidas p ON p.id = j.partida_id AND p.grupo_id = j.grupo_id
        WHERE j.grupo_id = ? 
          AND (j.equipo_a_jugador1 = ? OR j.equipo_a_jugador2 = ? OR j.equipo_b_jugador1 = ? OR j.equipo_b_jugador2 = ?)
          AND p.fecha_inicio IS NOT NULL
        ORDER BY p.fecha_inicio ASC, j.num_juego ASC
    ");
    $stmt->execute([$grupoId, $jugadorId, $jugadorId, $jugadorId, $jugadorId]);
    $juegos = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $acumulado = 0;
    $acumuladoPorFecha = [];

    foreach ($juegos as $j) {
        $esEquipoA = ($j['equipo_a_jugador1'] == $jugadorId || $j['equipo_a_jugador2'] == $jugadorId);
        $gano = ($esEquipoA && $j['ganador'] === 'A') || (!$esEquipoA && $j['ganador'] === 'B');
        $delta = $gano ? (int)$j['rayas'] : -(int)$j['rayas'];
        $acumulado += $delta;
        $fecha = $j['fecha'];
        $acumuladoPorFecha[$fecha] = $acumulado;
    }

    $evolucion = [];
    foreach ($acumuladoPorFecha as $fecha => $total) {
        $evolucion[] = ['fecha' => $fecha, 'rayas' => $total];
    }

    echo json_encode([
        'success' => true,
        'jugador_id' => $jugadorId,
        'evolucion' => $evolucion,
        'total_actual' => $acumulado
    ]);

} catch (Exception $e) {
    error_log("Error en get_player_evolution.php: " . $e->getMessage());
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
?>