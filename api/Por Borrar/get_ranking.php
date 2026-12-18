<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

require_once __DIR__ . '/config.php';
require_once 'auth.php';

// Verificar autenticación
$grupoId = verificarAutenticacion();
if (!$grupoId) {
    exit;
}

try {
    // ============================================
    // 1. RANKING GLOBAL (Igual que tu código original)
    // ============================================
    $stmt = $pdo->prepare("
        SELECT 
            j.id,
            j.nombre as name,
            j.img,
            COALESCE(ej.total_rayas, 0) as rayas_totales,
            COALESCE(ej.total_juegos, 0) as total_juegos,
            COALESCE(ej.partidas_ganadas, 0) as partidas_ganadas
        FROM jugadores j
        LEFT JOIN estadisticas_jugadores ej ON j.id = ej.jugador_id AND ej.grupo_id = j.grupo_id
        WHERE j.grupo_id = ? AND j.activo = 1
        ORDER BY COALESCE(ej.total_rayas, 0) DESC
    ");
    $stmt->execute([$grupoId]);
    $ranking = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // Escapar datos para evitar XSS
    foreach ($ranking as &$jugador) {
        $jugador['name'] = htmlspecialchars($jugador['name'], ENT_QUOTES, 'UTF-8');
        $jugador['img'] = $jugador['img'] ?: "https://api.dicebear.com/7.x/avataaars/svg?seed=" . urlencode($jugador['name']);
    }

    // ============================================
    // 2. RANKING POR AÑO (Calculado en tiempo real)
    // ============================================
    $stmtAnual = $pdo->prepare("
        SELECT 
            YEAR(p.fecha_inicio) AS anio,
            jg.id AS jugador_id,
            jg.nombre,
            jg.img,
            COUNT(j.id) AS total_juegos,
            COALESCE(SUM(
                CASE 
                    WHEN (j.equipo_a_jugador1 = jg.id OR j.equipo_a_jugador2 = jg.id) AND j.ganador = 'A' THEN j.rayas
                    WHEN (j.equipo_b_jugador1 = jg.id OR j.equipo_b_jugador2 = jg.id) AND j.ganador = 'B' THEN j.rayas
                    WHEN (j.equipo_a_jugador1 = jg.id OR j.equipo_a_jugador2 = jg.id) AND j.ganador = 'B' THEN -j.rayas
                    WHEN (j.equipo_b_jugador1 = jg.id OR j.equipo_b_jugador2 = jg.id) AND j.ganador = 'A' THEN -j.rayas
                    ELSE 0
                END
            ), 0) AS rayas_totales
        FROM jugadores jg
        INNER JOIN juegos j 
            ON jg.id IN (j.equipo_a_jugador1, j.equipo_a_jugador2, j.equipo_b_jugador1, j.equipo_b_jugador2)
           AND j.grupo_id = jg.grupo_id
        INNER JOIN partidas p ON p.id = j.partida_id AND p.grupo_id = j.grupo_id
        WHERE jg.grupo_id = ? AND jg.activo = 1 AND p.fecha_inicio IS NOT NULL
        GROUP BY YEAR(p.fecha_inicio), jg.id
        ORDER BY anio DESC, rayas_totales DESC
    ");
    $stmtAnual->execute([$grupoId]);
    $rankingAnualRaw = $stmtAnual->fetchAll(PDO::FETCH_ASSOC);

    $rankingPorAnio = [];
    foreach ($rankingAnualRaw as $r) {
        $anio = (string)$r['anio'];
        if (!isset($rankingPorAnio[$anio])) $rankingPorAnio[$anio] = [];
        
        $rankingPorAnio[$anio][] = [
            'id' => (int)$r['jugador_id'],
            'name' => htmlspecialchars($r['nombre'], ENT_QUOTES, 'UTF-8'),
            'img' => $r['img'] ?: "https://api.dicebear.com/7.x/avataaars/svg?seed=" . urlencode($r['nombre']),
            'rayas_totales' => (int)$r['rayas_totales'],
            'total_juegos' => (int)$r['total_juegos']
        ];
    }
    krsort($rankingPorAnio); // Ordenar años de más reciente a más antiguo

    // ============================================
    // 3. Respuesta final
    // ============================================
    echo json_encode([
        'success' => true,
        'ranking' => $ranking,                    // Global (formato original)
        'ranking_por_anio' => $rankingPorAnio,    // NUEVO
        'anios_disponibles' => array_keys($rankingPorAnio) // NUEVO
    ]);
    
} catch(Exception $e) {
    error_log("Error en get_ranking.php: " . $e->getMessage());
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Error al obtener el ranking'
    ]);
}
?>