<?php
// api/get_stats_parejas.php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/auth.php';

$grupoId = verificarAutenticacion();
if (!$grupoId) exit;

try {
    // ============================================
    // 1. Obtener TODOS los juegos con su año correspondiente
    // ============================================
    $stmt = $pdo->prepare("
        SELECT 
            j.id,
            j.equipo_a_jugador1,
            j.equipo_a_jugador2,
            j.equipo_b_jugador1,
            j.equipo_b_jugador2,
            j.rayas,
            j.ganador,
            YEAR(p.fecha_inicio) AS anio
        FROM juegos j
        INNER JOIN partidas p ON p.id = j.partida_id AND p.grupo_id = j.grupo_id
        WHERE j.grupo_id = ? AND p.fecha_inicio IS NOT NULL
        ORDER BY j.id DESC
    ");
    $stmt->execute([$grupoId]);
    $juegos = $stmt->fetchAll(PDO::FETCH_ASSOC);
    
    // ============================================
    // 2. Obtener información de jugadores
    // ============================================
    $stmtJugadores = $pdo->prepare("
        SELECT id, nombre, img 
        FROM jugadores 
        WHERE grupo_id = ? AND activo = 1
    ");
    $stmtJugadores->execute([$grupoId]);
    $jugadoresDB = $stmtJugadores->fetchAll(PDO::FETCH_ASSOC);
    
    $jugadoresInfo = [];
    foreach ($jugadoresDB as $j) {
        $jugadoresInfo[$j['id']] = [
            'nombre' => $j['nombre'],
            'img' => $j['img'] ?: "https://api.dicebear.com/7.x/avataaars/svg?seed=" . urlencode($j['nombre'])
        ];
    }
    
    // ============================================
    // 3. Procesar juegos (Global + Por Año)
    // ============================================
    $parejasStatsGlobal = [];
    $parejasStatsAnual = []; // [anio][key] => stats
    
    foreach ($juegos as $juego) {
        $anio = $juego['anio'] ? (string)$juego['anio'] : 'Sin Fecha';
        
        $equipos = [
            ['a1' => $juego['equipo_a_jugador1'], 'a2' => $juego['equipo_a_jugador2'], 'lado' => 'A'],
            ['a1' => $juego['equipo_b_jugador1'], 'a2' => $juego['equipo_b_jugador2'], 'lado' => 'B'],
        ];
        
        foreach ($equipos as $eq) {
            $ids = [];
            if ($eq['a1']) $ids[] = $eq['a1'];
            if ($eq['a2']) $ids[] = $eq['a2'];
            if (count($ids) != 2) continue;
            
            sort($ids);
            $key = $ids[0] . '_' . $ids[1];
            $victoria = ($juego['ganador'] === $eq['lado']);
            
            // --- Acumulador GLOBAL ---
            if (!isset($parejasStatsGlobal[$key])) {
                $parejasStatsGlobal[$key] = [
                    'jugador1_id' => $ids[0], 'jugador2_id' => $ids[1],
                    'veces_jugadas' => 0, 'victorias' => 0, 'derrotas' => 0,
                    'rayas_ganadas' => 0, 'rayas_perdidas' => 0
                ];
            }
            $parejasStatsGlobal[$key]['veces_jugadas']++;
            if ($victoria) {
                $parejasStatsGlobal[$key]['victorias']++;
                $parejasStatsGlobal[$key]['rayas_ganadas'] += $juego['rayas'];
            } else {
                $parejasStatsGlobal[$key]['derrotas']++;
                $parejasStatsGlobal[$key]['rayas_perdidas'] += $juego['rayas'];
            }
            
            // --- Acumulador POR AÑO ---
            if (!isset($parejasStatsAnual[$anio])) $parejasStatsAnual[$anio] = [];
            if (!isset($parejasStatsAnual[$anio][$key])) {
                $parejasStatsAnual[$anio][$key] = [
                    'jugador1_id' => $ids[0], 'jugador2_id' => $ids[1],
                    'veces_jugadas' => 0, 'victorias' => 0, 'derrotas' => 0,
                    'rayas_ganadas' => 0, 'rayas_perdidas' => 0
                ];
            }
            $parejasStatsAnual[$anio][$key]['veces_jugadas']++;
            if ($victoria) {
                $parejasStatsAnual[$anio][$key]['victorias']++;
                $parejasStatsAnual[$anio][$key]['rayas_ganadas'] += $juego['rayas'];
            } else {
                $parejasStatsAnual[$anio][$key]['derrotas']++;
                $parejasStatsAnual[$anio][$key]['rayas_perdidas'] += $juego['rayas'];
            }
        }
    }
    
    // ============================================
    // 4. Función helper para construir el bloque completo de estadísticas
    // ============================================
    $construirBloqueEstadisticas = function(array $statsRaw) use ($jugadoresInfo) {
        $parejas = [];
        foreach ($statsRaw as $key => $stats) {
            if (!isset($jugadoresInfo[$stats['jugador1_id']]) || !isset($jugadoresInfo[$stats['jugador2_id']])) continue;
            if ($stats['jugador1_id'] == $stats['jugador2_id']) continue;
            
            $j1 = $jugadoresInfo[$stats['jugador1_id']];
            $j2 = $jugadoresInfo[$stats['jugador2_id']];
            
            $rayas_totales = $stats['rayas_ganadas'] - $stats['rayas_perdidas'];
            $porcentaje = $stats['veces_jugadas'] > 0 
                ? round(($stats['victorias'] / $stats['veces_jugadas']) * 100, 1) : 0;
            
            $parejas[] = [
                'jugador1_id' => $stats['jugador1_id'],
                'jugador2_id' => $stats['jugador2_id'],
                'jugador1_nombre' => htmlspecialchars($j1['nombre'], ENT_QUOTES, 'UTF-8'),
                'jugador2_nombre' => htmlspecialchars($j2['nombre'], ENT_QUOTES, 'UTF-8'),
                'jugador1_img' => $j1['img'],
                'jugador2_img' => $j2['img'],
                'veces_jugadas' => $stats['veces_jugadas'],
                'victorias' => $stats['victorias'],
                'derrotas' => $stats['derrotas'],
                'rayas_ganadas' => $stats['rayas_ganadas'],
                'rayas_perdidas' => $stats['rayas_perdidas'],
                'rayas_totales' => $rayas_totales,
                'diferencia' => $rayas_totales,
                'diferencia_rayas' => $rayas_totales,
                'porcentaje_victorias' => $porcentaje
            ];
        }
        
        // Ordenamientos y Top
        $mejoresParejas = $parejas;
        usort($mejoresParejas, fn($a, $b) => ($b['diferencia'] != $a['diferencia']) ? $b['diferencia'] - $a['diferencia'] : $b['victorias'] - $a['victorias']);
        $mejoresParejas = array_slice($mejoresParejas, 0, 10);
        
        $peoresParejas = $parejas;
        usort($peoresParejas, fn($a, $b) => ($a['diferencia'] != $b['diferencia']) ? $a['diferencia'] - $b['diferencia'] : $b['derrotas'] - $a['derrotas']);
        $peoresParejas = array_slice($peoresParejas, 0, 10);
        
        $topRayasTotales = $parejas;
        usort($topRayasTotales, fn($a, $b) => $b['rayas_totales'] - $a['rayas_totales']);
        $topRayasTotales = array_slice($topRayasTotales, 0, 10);
        
        $topRayasGanadas = $parejas;
        usort($topRayasGanadas, fn($a, $b) => $b['rayas_ganadas'] - $a['rayas_ganadas']);
        $topRayasGanadas = array_slice($topRayasGanadas, 0, 10);
        
        $topRayasPerdidas = $parejas;
        usort($topRayasPerdidas, fn($a, $b) => $b['rayas_perdidas'] - $a['rayas_perdidas']);
        $topRayasPerdidas = array_slice($topRayasPerdidas, 0, 10);
        
        return [
            'total_parejas' => count($parejas),
            'total_juegos_analizados' => array_sum(array_column($parejas, 'veces_jugadas')),
            'total_rayas_ganadas' => array_sum(array_column($parejas, 'rayas_ganadas')),
            'total_rayas_perdidas' => array_sum(array_column($parejas, 'rayas_perdidas')),
            'total_rayas_neta' => array_sum(array_column($parejas, 'rayas_ganadas')) - array_sum(array_column($parejas, 'rayas_perdidas')),
            'parejas' => $parejas,
            'mejores_parejas' => $mejoresParejas,
            'peores_parejas' => $peoresParejas,
            'mejor_pareja' => !empty($mejoresParejas) ? $mejoresParejas[0] : null,
            'peor_pareja' => !empty($peoresParejas) ? $peoresParejas[0] : null,
            'top_rayas_totales' => $topRayasTotales,
            'top_rayas_ganadas' => $topRayasGanadas,
            'top_rayas_perdidas' => $topRayasPerdidas
        ];
    };
    
    // ============================================
    // 5. Construir respuestas
    // ============================================
    $respuestaGlobal = $construirBloqueEstadisticas($parejasStatsGlobal);
    $respuestaGlobal['success'] = true;
    $respuestaGlobal['timestamp'] = time();
    
    $respuestaPorAnio = [];
    foreach ($parejasStatsAnual as $anio => $stats) {
        $bloque = $construirBloqueEstadisticas($stats);
        // Si no hay parejas válidas, no lo agregamos para no ensuciar el selector
        if ($bloque['total_parejas'] > 0) {
            $respuestaPorAnio[$anio] = $bloque;
        }
    }
    krsort($respuestaPorAnio); // Ordenar años de más reciente a más antiguo
    
    // ============================================
    // 6. Respuesta final
    // ============================================
    echo json_encode(array_merge($respuestaGlobal, [
        'parejas_por_anio' => $respuestaPorAnio,
        'anios_disponibles' => array_keys($respuestaPorAnio)
    ]));
    
} catch(PDOException $e) {
    error_log("Error en get_stats_parejas.php: " . $e->getMessage());
    echo json_encode(['success' => false, 'error' => 'Error de BD: ' . $e->getMessage()]);
} catch(Exception $e) {
    error_log("Error en get_stats_parejas.php: " . $e->getMessage());
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
?>