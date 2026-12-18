-- phpMyAdmin SQL Dump
-- version 5.2.3
-- https://www.phpmyadmin.net/
--
-- Servidor: 127.0.0.1:3306
-- Tiempo de generación: 18-12-2026 a las 19:10:43
-- Versión del servidor: 8.4.7
-- Versión de PHP: 8.3.28

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Base de datos: `multigrupos`
--

DELIMITER $$
--
-- Procedimientos
--
DROP PROCEDURE IF EXISTS `actualizar_estadisticas_jugador`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `actualizar_estadisticas_jugador` (IN `p_jugador_id` INT)   BEGIN
    DECLARE v_total_rayas INT;
    DECLARE v_total_juegos INT;
    DECLARE v_ganadas INT;
    DECLARE v_mano INT;
    
    SELECT COALESCE(SUM(
        CASE 
            WHEN (equipo_a_jugador1 = p_jugador_id OR equipo_a_jugador2 = p_jugador_id) AND ganador = 'A' THEN rayas
            WHEN (equipo_b_jugador1 = p_jugador_id OR equipo_b_jugador2 = p_jugador_id) AND ganador = 'B' THEN rayas
            WHEN (equipo_a_jugador1 = p_jugador_id OR equipo_a_jugador2 = p_jugador_id) AND ganador = 'B' THEN -rayas
            WHEN (equipo_b_jugador1 = p_jugador_id OR equipo_b_jugador2 = p_jugador_id) AND ganador = 'A' THEN -rayas
            ELSE 0
        END
    ), 0) INTO v_total_rayas
    FROM juegos
    WHERE equipo_a_jugador1 = p_jugador_id 
       OR equipo_a_jugador2 = p_jugador_id
       OR equipo_b_jugador1 = p_jugador_id
       OR equipo_b_jugador2 = p_jugador_id;
    
    SELECT COUNT(*) INTO v_total_juegos
    FROM juegos
    WHERE equipo_a_jugador1 = p_jugador_id 
       OR equipo_a_jugador2 = p_jugador_id
       OR equipo_b_jugador1 = p_jugador_id
       OR equipo_b_jugador2 = p_jugador_id;
    
    SELECT COUNT(*) INTO v_ganadas
    FROM juegos
    WHERE (equipo_a_jugador1 = p_jugador_id OR equipo_a_jugador2 = p_jugador_id) AND ganador = 'A'
       OR (equipo_b_jugador1 = p_jugador_id OR equipo_b_jugador2 = p_jugador_id) AND ganador = 'B';
    
    SELECT COUNT(*) INTO v_mano
    FROM juegos
    WHERE jugador_mano_id = p_jugador_id;
    
    INSERT INTO estadisticas_jugadores 
        (jugador_id, total_rayas, total_juegos, partidas_ganadas, partidas_perdidas, veces_mano, promedio_rayas_por_juego)
    VALUES 
        (p_jugador_id, v_total_rayas, v_total_juegos, v_ganadas, 
         v_total_juegos - v_ganadas, v_mano,
         IF(v_total_juegos > 0, v_total_rayas / v_total_juegos, 0))
    ON DUPLICATE KEY UPDATE
        total_rayas = VALUES(total_rayas),
        total_juegos = VALUES(total_juegos),
        partidas_ganadas = VALUES(partidas_ganadas),
        partidas_perdidas = VALUES(partidas_perdidas),
        veces_mano = VALUES(veces_mano),
        promedio_rayas_por_juego = VALUES(promedio_rayas_por_juego),
        ultima_actualizacion = NOW();
END$$

DROP PROCEDURE IF EXISTS `actualizar_estadisticas_jugador_por_grupo`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `actualizar_estadisticas_jugador_por_grupo` (IN `p_jugador_id` INT(2), IN `p_grupo_id` INT(1))   BEGIN
    DECLARE v_total_rayas INT;
    DECLARE v_total_juegos INT;
    DECLARE v_ganadas INT;
    DECLARE v_mano INT;
    
    -- Calcular rayas totales del jugador en el grupo específico
    SELECT COALESCE(SUM(
        CASE 
            WHEN (jg.equipo_a_jugador1 = p_jugador_id OR jg.equipo_a_jugador2 = p_jugador_id) AND jg.ganador = 'A' THEN jg.rayas
            WHEN (jg.equipo_b_jugador1 = p_jugador_id OR jg.equipo_b_jugador2 = p_jugador_id) AND jg.ganador = 'B' THEN jg.rayas
            WHEN (jg.equipo_a_jugador1 = p_jugador_id OR jg.equipo_a_jugador2 = p_jugador_id) AND jg.ganador = 'B' THEN -jg.rayas
            WHEN (jg.equipo_b_jugador1 = p_jugador_id OR jg.equipo_b_jugador2 = p_jugador_id) AND jg.ganador = 'A' THEN -jg.rayas
            ELSE 0
        END
    ), 0) INTO v_total_rayas
    FROM juegos jg
    WHERE jg.grupo_id = p_grupo_id
      AND (jg.equipo_a_jugador1 = p_jugador_id 
        OR jg.equipo_a_jugador2 = p_jugador_id
        OR jg.equipo_b_jugador1 = p_jugador_id
        OR jg.equipo_b_jugador2 = p_jugador_id);
    
    -- Calcular total de juegos
    SELECT COUNT(*) INTO v_total_juegos
    FROM juegos jg
    WHERE jg.grupo_id = p_grupo_id
      AND (jg.equipo_a_jugador1 = p_jugador_id 
        OR jg.equipo_a_jugador2 = p_jugador_id
        OR jg.equipo_b_jugador1 = p_jugador_id
        OR jg.equipo_b_jugador2 = p_jugador_id);
    
    -- Calcular partidas ganadas
    SELECT COUNT(*) INTO v_ganadas
    FROM juegos jg
    WHERE jg.grupo_id = p_grupo_id
      AND ((jg.equipo_a_jugador1 = p_jugador_id OR jg.equipo_a_jugador2 = p_jugador_id) AND jg.ganador = 'A')
       OR ((jg.equipo_b_jugador1 = p_jugador_id OR jg.equipo_b_jugador2 = p_jugador_id) AND jg.ganador = 'B');
    
    -- Calcular veces que fue mano
    SELECT COUNT(*) INTO v_mano
    FROM juegos jg
    WHERE jg.grupo_id = p_grupo_id
      AND jg.jugador_mano_id = p_jugador_id;
    
    -- Insertar o actualizar estadísticas
    INSERT INTO estadisticas_jugadores 
        (jugador_id, grupo_id, total_rayas, total_juegos, partidas_ganadas, partidas_perdidas, veces_mano, promedio_rayas_por_juego)
    VALUES 
        (p_jugador_id, p_grupo_id, v_total_rayas, v_total_juegos, v_ganadas, 
         v_total_juegos - v_ganadas, v_mano,
         IF(v_total_juegos > 0, v_total_rayas / v_total_juegos, 0))
    ON DUPLICATE KEY UPDATE
        total_rayas = VALUES(total_rayas),
        total_juegos = VALUES(total_juegos),
        partidas_ganadas = VALUES(partidas_ganadas),
        partidas_perdidas = VALUES(partidas_perdidas),
        veces_mano = VALUES(veces_mano),
        promedio_rayas_por_juego = VALUES(promedio_rayas_por_juego),
        ultima_actualizacion = NOW();
END$$

DROP PROCEDURE IF EXISTS `actualizar_todas_estadisticas`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `actualizar_todas_estadisticas` ()   BEGIN
    DECLARE done INT DEFAULT FALSE;
    DECLARE v_jugador_id INT;
    DECLARE cur CURSOR FOR SELECT id FROM jugadores WHERE activo = TRUE;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
    
    OPEN cur;
    read_loop: LOOP
        FETCH cur INTO v_jugador_id;
        IF done THEN
            LEAVE read_loop;
        END IF;
        CALL actualizar_estadisticas_jugador(v_jugador_id);
    END LOOP;
    CLOSE cur;
END$$

DROP PROCEDURE IF EXISTS `actualizar_todas_estadisticas_grupo`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `actualizar_todas_estadisticas_grupo` (IN `p_grupo_id` INT(1))   BEGIN
    DECLARE done INT DEFAULT FALSE;
    DECLARE v_jugador_id INT;
    DECLARE cur CURSOR FOR 
        SELECT jugador_id FROM grupo_jugadores 
        WHERE grupo_id = p_grupo_id AND activo = 1;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
    
    OPEN cur;
    read_loop: LOOP
        FETCH cur INTO v_jugador_id;
        IF done THEN
            LEAVE read_loop;
        END IF;
        CALL actualizar_estadisticas_jugador_por_grupo(v_jugador_id, p_grupo_id);
    END LOOP;
    CLOSE cur;
END$$

DROP PROCEDURE IF EXISTS `agregar_jugador_a_grupo`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `agregar_jugador_a_grupo` (IN `p_grupo_id` INT, IN `p_jugador_id` INT)   BEGIN
    INSERT INTO grupo_jugadores (grupo_id, jugador_id, activo, fecha_ingreso)
    VALUES (p_grupo_id, p_jugador_id, 1, NOW())
    ON DUPLICATE KEY UPDATE activo = 1, fecha_ingreso = NOW();
    
    -- Crear estadísticas iniciales si no existen
    INSERT INTO estadisticas_jugadores (jugador_id, grupo_id, total_rayas, total_juegos, partidas_ganadas, partidas_perdidas, veces_mano, promedio_rayas_por_juego)
    VALUES (p_jugador_id, p_grupo_id, 0, 0, 0, 0, 0, 0)
    ON DUPLICATE KEY UPDATE jugador_id = jugador_id;
END$$

DROP PROCEDURE IF EXISTS `eliminar_jugador_de_grupo`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `eliminar_jugador_de_grupo` (IN `p_grupo_id` INT, IN `p_jugador_id` INT)   BEGIN
    UPDATE grupo_jugadores SET activo = 0 WHERE grupo_id = p_grupo_id AND jugador_id = p_jugador_id;
    
    -- Opcional: mantener estadísticas históricas, solo marcar como inactivo
END$$

DROP PROCEDURE IF EXISTS `obtener_estadisticas_parejas`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `obtener_estadisticas_parejas` ()   BEGIN
    SELECT 
        j1.id as jugador1_id,
        j1.nombre as jugador1_nombre,
        j1.avatar_url as jugador1_img,
        j2.id as jugador2_id,
        j2.nombre as jugador2_nombre,
        j2.avatar_url as jugador2_img,
        COUNT(*) as veces_jugadas,
        SUM(CASE 
            WHEN (jg.equipo_a_jugador1 IN (j1.id, j2.id) AND jg.equipo_a_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'A') 
                OR (jg.equipo_b_jugador1 IN (j1.id, j2.id) AND jg.equipo_b_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'B')
            THEN 1 ELSE 0 END) as victorias,
        SUM(CASE 
            WHEN (jg.equipo_a_jugador1 IN (j1.id, j2.id) AND jg.equipo_a_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'A') 
                OR (jg.equipo_b_jugador1 IN (j1.id, j2.id) AND jg.equipo_b_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'B')
            THEN jg.rayas ELSE 0 END) as rayas_ganadas,
        SUM(CASE 
            WHEN (jg.equipo_a_jugador1 IN (j1.id, j2.id) AND jg.equipo_a_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'B') 
                OR (jg.equipo_b_jugador1 IN (j1.id, j2.id) AND jg.equipo_b_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'A')
            THEN jg.rayas ELSE 0 END) as rayas_perdidas
    FROM jugadores j1
    JOIN jugadores j2 ON j1.id < j2.id
    LEFT JOIN juegos jg ON 
        (jg.equipo_a_jugador1 IN (j1.id, j2.id) AND jg.equipo_a_jugador2 IN (j1.id, j2.id))
        OR (jg.equipo_b_jugador1 IN (j1.id, j2.id) AND jg.equipo_b_jugador2 IN (j1.id, j2.id))
    WHERE j1.activo = 1 AND j2.activo = 1
    GROUP BY j1.id, j2.id
    HAVING veces_jugadas > 0
    ORDER BY victorias DESC, rayas_ganadas DESC;
END$$

DROP PROCEDURE IF EXISTS `obtener_estadisticas_parejas_por_grupo`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `obtener_estadisticas_parejas_por_grupo` (IN `p_grupo_id` INT)   BEGIN
    SELECT 
        j1.id as jugador1_id,
        j1.nombre as jugador1_nombre,
        COALESCE(j1.avatar_url, '') as jugador1_img,
        j2.id as jugador2_id,
        j2.nombre as jugador2_nombre,
        COALESCE(j2.avatar_url, '') as jugador2_img,
        COUNT(*) as veces_jugadas,
        SUM(CASE 
            WHEN (jg.equipo_a_jugador1 IN (j1.id, j2.id) AND jg.equipo_a_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'A') 
                OR (jg.equipo_b_jugador1 IN (j1.id, j2.id) AND jg.equipo_b_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'B')
            THEN 1 ELSE 0 END) as victorias,
        SUM(CASE 
            WHEN (jg.equipo_a_jugador1 IN (j1.id, j2.id) AND jg.equipo_a_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'A') 
                OR (jg.equipo_b_jugador1 IN (j1.id, j2.id) AND jg.equipo_b_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'B')
            THEN jg.rayas ELSE 0 END) as rayas_ganadas,
        SUM(CASE 
            WHEN (jg.equipo_a_jugador1 IN (j1.id, j2.id) AND jg.equipo_a_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'B') 
                OR (jg.equipo_b_jugador1 IN (j1.id, j2.id) AND jg.equipo_b_jugador2 IN (j1.id, j2.id) AND jg.ganador = 'A')
            THEN jg.rayas ELSE 0 END) as rayas_perdidas
    FROM grupo_jugadores gj1
    JOIN grupo_jugadores gj2 ON gj1.grupo_id = gj2.grupo_id AND gj1.grupo_id = p_grupo_id AND gj1.jugador_id < gj2.jugador_id
    JOIN jugadores j1 ON gj1.jugador_id = j1.id
    JOIN jugadores j2 ON gj2.jugador_id = j2.id
    INNER JOIN juegos jg ON jg.grupo_id = p_grupo_id
        AND ((jg.equipo_a_jugador1 IN (j1.id, j2.id) AND jg.equipo_a_jugador2 IN (j1.id, j2.id))
          OR (jg.equipo_b_jugador1 IN (j1.id, j2.id) AND jg.equipo_b_jugador2 IN (j1.id, j2.id)))
    WHERE gj1.activo = 1 AND gj2.activo = 1
    GROUP BY j1.id, j2.id
    ORDER BY victorias DESC, rayas_ganadas DESC;
END$$

DROP PROCEDURE IF EXISTS `obtener_historial_por_grupo`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `obtener_historial_por_grupo` (IN `p_grupo_id` INT)   BEGIN
    SELECT 
        p.id,
        p.tipo_ronda as tipo,
        DATE_FORMAT(p.fecha_inicio, '%Y-%m-%d %H:%i:%s') as fecha,
        DATE_FORMAT(p.fecha_fin, '%Y-%m-%d %H:%i:%s') as fechaFin,
        p.num_ronda as numRonda,
        p.estado,
        (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
                'id', j.id,
                'n', j.nombre,
                'r', COALESCE(pj.rayas_finales, 0),
                'jj', COALESCE(pj.juegos_jugados, 0),
                'img', j.avatar_url,
                'email', j.email,
                'phone', j.telefono
            )
        ) FROM partida_jugadores pj 
          JOIN jugadores j ON pj.jugador_id = j.id 
          WHERE pj.partida_id = p.id) as jugadores,
        (SELECT JSON_ARRAYAGG(
            JSON_OBJECT(
                'j', jg.num_juego,
                'numRonda', jg.num_ronda,
                'ptsW', jg.puntos_equipo_a,
                'ptsL', jg.puntos_equipo_b,
                'r', jg.rayas,
                'gan', (
                    SELECT JSON_ARRAYAGG(ja.nombre) FROM jugadores ja 
                    WHERE ja.id IN (jg.equipo_a_jugador1, jg.equipo_a_jugador2) AND jg.ganador = 'A'
                       OR ja.id IN (jg.equipo_b_jugador1, jg.equipo_b_jugador2) AND jg.ganador = 'B'
                ),
                'per', (
                    SELECT JSON_ARRAYAGG(ja.nombre) FROM jugadores ja 
                    WHERE ja.id IN (jg.equipo_a_jugador1, jg.equipo_a_jugador2) AND jg.ganador = 'B'
                       OR ja.id IN (jg.equipo_b_jugador1, jg.equipo_b_jugador2) AND jg.ganador = 'A'
                ),
                'mano', (SELECT nombre FROM jugadores WHERE id = jg.jugador_mano_id),
                'resting', (
                    SELECT JSON_ARRAYAGG(ja.nombre) FROM jugadores ja 
                    WHERE ja.id IN (jg.descanso_jugador1, jg.descanso_jugador2) AND ja.id IS NOT NULL
                )
            )
        ) FROM juegos jg WHERE jg.partida_id = p.id) as log
    FROM partidas p
    WHERE p.grupo_id = p_grupo_id
    ORDER BY p.fecha_inicio DESC;
END$$

DROP PROCEDURE IF EXISTS `obtener_jugadores_por_grupo`$$
CREATE DEFINER=`domino_app`@`localhost` PROCEDURE `obtener_jugadores_por_grupo` (IN `p_grupo_id` INT)   BEGIN
    SELECT 
        j.id,
        j.nombre,
        j.email,
        j.telefono,
        j.avatar_url,
        gj.fecha_ingreso,
        gj.activo as activo_en_grupo
    FROM grupo_jugadores gj
    JOIN jugadores j ON gj.jugador_id = j.id
    WHERE gj.grupo_id = p_grupo_id AND gj.activo = 1 AND j.activo = 1
    ORDER BY j.nombre;
END$$

DELIMITER ;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `configuracion`
--

DROP TABLE IF EXISTS `configuracion`;
CREATE TABLE IF NOT EXISTS `configuracion` (
  `id` int NOT NULL AUTO_INCREMENT,
  `clave` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `valor` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `descripcion` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `clave` (`clave`)
) ENGINE=MyISAM AUTO_INCREMENT=6 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `estadisticas_jugadores`
--

DROP TABLE IF EXISTS `estadisticas_jugadores`;
CREATE TABLE IF NOT EXISTS `estadisticas_jugadores` (
  `jugador_id` int NOT NULL,
  `grupo_id` int DEFAULT NULL,
  `total_rayas` int DEFAULT '0',
  `total_juegos` int DEFAULT '0',
  `partidas_ganadas` int DEFAULT '0',
  `partidas_perdidas` int DEFAULT '0',
  `veces_mano` int DEFAULT '0',
  `promedio_rayas_por_juego` decimal(5,2) DEFAULT '0.00',
  `ultima_actualizacion` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`jugador_id`),
  KEY `idx_estadisticas_grupo` (`grupo_id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura Stand-in para la vista `estadisticas_resumen_grupo`
-- (Véase abajo para la vista actual)
--
DROP VIEW IF EXISTS `estadisticas_resumen_grupo`;
CREATE TABLE IF NOT EXISTS `estadisticas_resumen_grupo` (
`grupo_id` int
,`grupo_nombre` varchar(100)
,`grupo_logo` text
,`total_jugadores` bigint
,`total_partidas` bigint
,`total_juegos` bigint
,`total_rayas_grupo` decimal(32,0)
,`total_juegos_jugados` decimal(32,0)
,`total_usuarios` bigint
);

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `grupos`
--

DROP TABLE IF EXISTS `grupos`;
CREATE TABLE IF NOT EXISTS `grupos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `nombre` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `descripcion` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `logo_url` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `fecha_creacion` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `activo` tinyint DEFAULT '1',
  `lid_group_wa` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `nombre` (`nombre`)
) ENGINE=MyISAM AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `grupo_jugadores`
--

DROP TABLE IF EXISTS `grupo_jugadores`;
CREATE TABLE IF NOT EXISTS `grupo_jugadores` (
  `grupo_id` int NOT NULL,
  `jugador_id` int NOT NULL,
  `activo` tinyint DEFAULT '1',
  `fecha_ingreso` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`grupo_id`,`jugador_id`),
  KEY `idx_grupo` (`grupo_id`),
  KEY `idx_jugador` (`jugador_id`)
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura Stand-in para la vista `historial_completo`
-- (Véase abajo para la vista actual)
--
DROP VIEW IF EXISTS `historial_completo`;
CREATE TABLE IF NOT EXISTS `historial_completo` (
`partida_id` int
,`fecha_inicio` datetime
,`tipo_ronda` int
,`num_juego` int
,`jugador_a1` varchar(100)
,`jugador_a2` varchar(100)
,`jugador_b1` varchar(100)
,`jugador_b2` varchar(100)
,`puntos_equipo_a` int
,`puntos_equipo_b` int
,`ganador` enum('A','B')
,`rayas` int
,`jugador_mano` varchar(100)
);

-- --------------------------------------------------------

--
-- Estructura Stand-in para la vista `historial_por_grupo`
-- (Véase abajo para la vista actual)
--
DROP VIEW IF EXISTS `historial_por_grupo`;
CREATE TABLE IF NOT EXISTS `historial_por_grupo` (
`partida_id` int
,`grupo_id` int
,`grupo_nombre` varchar(100)
,`grupo_logo` text
,`fecha_inicio` datetime
,`tipo_ronda` int
,`num_juego` int
,`jugador_a1` varchar(100)
,`jugador_a2` varchar(100)
,`jugador_b1` varchar(100)
,`jugador_b2` varchar(100)
,`puntos_equipo_a` int
,`puntos_equipo_b` int
,`ganador` enum('A','B')
,`rayas` int
,`jugador_mano` varchar(100)
);

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `juegos`
--

DROP TABLE IF EXISTS `juegos`;
CREATE TABLE IF NOT EXISTS `juegos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `partida_id` int NOT NULL,
  `grupo_id` int DEFAULT NULL,
  `num_juego` int NOT NULL,
  `num_ronda` int DEFAULT '1',
  `equipo_a_jugador1` int DEFAULT NULL,
  `equipo_a_jugador2` int DEFAULT NULL,
  `equipo_b_jugador1` int DEFAULT NULL,
  `equipo_b_jugador2` int DEFAULT NULL,
  `jugador_mano_id` int DEFAULT NULL,
  `puntos_equipo_a` int DEFAULT '0',
  `puntos_equipo_b` int DEFAULT '0',
  `ganador` enum('A','B') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `rayas` int NOT NULL,
  `descanso_jugador1` int DEFAULT NULL,
  `descanso_jugador2` int DEFAULT NULL,
  `creado_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `es_especial` tinyint(1) DEFAULT '0',
  PRIMARY KEY (`id`),
  KEY `partida_id` (`partida_id`),
  KEY `equipo_a_jugador1` (`equipo_a_jugador1`),
  KEY `equipo_a_jugador2` (`equipo_a_jugador2`),
  KEY `equipo_b_jugador1` (`equipo_b_jugador1`),
  KEY `equipo_b_jugador2` (`equipo_b_jugador2`),
  KEY `jugador_mano_id` (`jugador_mano_id`),
  KEY `idx_juegos_grupo` (`grupo_id`),
  KEY `idx_juegos_partida_grupo` (`partida_id`,`grupo_id`)
) ENGINE=MyISAM AUTO_INCREMENT=686 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `jugadores`
--

DROP TABLE IF EXISTS `jugadores`;
CREATE TABLE IF NOT EXISTS `jugadores` (
  `id` int NOT NULL AUTO_INCREMENT,
  `grupo_id` int DEFAULT NULL,
  `nombre` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `telefono` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `fecha_nacimiento` date DEFAULT NULL,
  `img` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
  `creado_en` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `ultima_actualizacion` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `activo` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`id`),
  KEY `idx_nombre` (`nombre`),
  KEY `idx_email` (`email`),
  KEY `idx_activo` (`activo`)
) ENGINE=InnoDB AUTO_INCREMENT=47 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `partidas`
--

DROP TABLE IF EXISTS `partidas`;
CREATE TABLE IF NOT EXISTS `partidas` (
  `id` int NOT NULL AUTO_INCREMENT,
  `grupo_id` int DEFAULT NULL,
  `tipo_ronda` int NOT NULL,
  `fecha_inicio` datetime NOT NULL,
  `fecha_fin` datetime DEFAULT NULL,
  `num_ronda` int DEFAULT '1',
  `estado` enum('activa','completada','abandonada') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT 'activa',
  `creado_por` int NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_partidas_grupo` (`grupo_id`)
) ENGINE=MyISAM AUTO_INCREMENT=163 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `partida_jugadores`
--

DROP TABLE IF EXISTS `partida_jugadores`;
CREATE TABLE IF NOT EXISTS `partida_jugadores` (
  `id` int NOT NULL AUTO_INCREMENT,
  `partida_id` int NOT NULL,
  `grupo_id` int DEFAULT NULL,
  `jugador_id` int NOT NULL,
  `rayas_iniciales` int DEFAULT '0',
  `rayas_finales` int DEFAULT '0',
  `juegos_jugados` int DEFAULT '0',
  `fecha_hora` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_partida_jugador` (`partida_id`,`jugador_id`),
  KEY `jugador_id` (`jugador_id`),
  KEY `grupo_id` (`grupo_id`),
  KEY `idx_pj_partida_grupo` (`partida_id`,`grupo_id`)
) ENGINE=MyISAM AUTO_INCREMENT=648 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `puntos_en_vivo`
--

DROP TABLE IF EXISTS `puntos_en_vivo`;
CREATE TABLE IF NOT EXISTS `puntos_en_vivo` (
  `id` int NOT NULL AUTO_INCREMENT,
  `partida_id` int NOT NULL,
  `juego_num` int NOT NULL,
  `ronda` int NOT NULL DEFAULT '1',
  `equipo_a_puntos` int NOT NULL DEFAULT '0',
  `equipo_b_puntos` int NOT NULL DEFAULT '0',
  `equipo_a_jugadores` text,
  `equipo_b_jugadores` text,
  `ultima_actualizacion` datetime NOT NULL,
  `jugador_mano` int NOT NULL,
  `activo` tinyint(1) DEFAULT '1',
  PRIMARY KEY (`id`),
  KEY `idx_partida_id` (`partida_id`),
  KEY `idx_puntos_vivo_partida` (`partida_id`)
) ENGINE=InnoDB AUTO_INCREMENT=2329 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `recuperacion_intentos`
--

DROP TABLE IF EXISTS `recuperacion_intentos`;
CREATE TABLE IF NOT EXISTS `recuperacion_intentos` (
  `id` int NOT NULL AUTO_INCREMENT,
  `email` varchar(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `ip` varchar(45) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `creado` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_email_fecha` (`email`,`creado`)
) ENGINE=MyISAM AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura de tabla para la tabla `usuarios`
--

DROP TABLE IF EXISTS `usuarios`;
CREATE TABLE IF NOT EXISTS `usuarios` (
  `id` int NOT NULL AUTO_INCREMENT,
  `grupo_id` int NOT NULL,
  `jugador_id` int NOT NULL,
  `username` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `password` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `rol` enum('admin','user') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT 'user',
  `activo` tinyint DEFAULT '1',
  `fecha_creacion` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `ultimo_acceso` timestamp NULL DEFAULT NULL,
  `debe_cambiar_password` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  KEY `grupo_id` (`grupo_id`),
  KEY `jugador_id` (`jugador_id`)
) ENGINE=MyISAM AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Estructura para la vista `estadisticas_resumen_grupo`
--
DROP TABLE IF EXISTS `estadisticas_resumen_grupo`;

DROP VIEW IF EXISTS `estadisticas_resumen_grupo`;
CREATE ALGORITHM=UNDEFINED DEFINER=`domino_app`@`localhost` SQL SECURITY DEFINER VIEW `estadisticas_resumen_grupo`  AS SELECT `g`.`id` AS `grupo_id`, `g`.`nombre` AS `grupo_nombre`, `g`.`logo_url` AS `grupo_logo`, count(distinct `gj`.`jugador_id`) AS `total_jugadores`, count(distinct `p`.`id`) AS `total_partidas`, count(distinct `jg`.`id`) AS `total_juegos`, coalesce(sum(`e`.`total_rayas`),0) AS `total_rayas_grupo`, coalesce(sum(`e`.`total_juegos`),0) AS `total_juegos_jugados`, (select count(0) from `multigrupos`.`usuarios` `u` where ((`u`.`grupo_id` = `g`.`id`) and (`u`.`activo` = 1))) AS `total_usuarios` FROM (((((`multigrupos`.`grupos` `g` left join `multigrupos`.`grupo_jugadores` `gj` on(((`g`.`id` = `gj`.`grupo_id`) and (`gj`.`activo` = 1)))) left join `multigrupos`.`jugadores` `j` on((`gj`.`jugador_id` = `j`.`id`))) left join `multigrupos`.`estadisticas_jugadores` `e` on(((`e`.`jugador_id` = `j`.`id`) and (`e`.`grupo_id` = `g`.`id`)))) left join `multigrupos`.`partidas` `p` on((`p`.`grupo_id` = `g`.`id`))) left join `multigrupos`.`juegos` `jg` on((`jg`.`grupo_id` = `g`.`id`))) WHERE (`g`.`activo` = 1) GROUP BY `g`.`id` ;

-- --------------------------------------------------------

--
-- Estructura para la vista `historial_completo`
--
DROP TABLE IF EXISTS `historial_completo`;

DROP VIEW IF EXISTS `historial_completo`;
CREATE ALGORITHM=UNDEFINED DEFINER=`domino_app`@`localhost` SQL SECURITY DEFINER VIEW `historial_completo`  AS SELECT `p`.`id` AS `partida_id`, `p`.`fecha_inicio` AS `fecha_inicio`, `p`.`tipo_ronda` AS `tipo_ronda`, `j`.`num_juego` AS `num_juego`, `ja1`.`nombre` AS `jugador_a1`, `ja2`.`nombre` AS `jugador_a2`, `jb1`.`nombre` AS `jugador_b1`, `jb2`.`nombre` AS `jugador_b2`, `j`.`puntos_equipo_a` AS `puntos_equipo_a`, `j`.`puntos_equipo_b` AS `puntos_equipo_b`, `j`.`ganador` AS `ganador`, `j`.`rayas` AS `rayas`, `jm`.`nombre` AS `jugador_mano` FROM ((((((`multigrupos`.`partidas` `p` join `multigrupos`.`juegos` `j` on((`p`.`id` = `j`.`partida_id`))) left join `multigrupos`.`jugadores` `ja1` on((`j`.`equipo_a_jugador1` = `ja1`.`id`))) left join `multigrupos`.`jugadores` `ja2` on((`j`.`equipo_a_jugador2` = `ja2`.`id`))) left join `multigrupos`.`jugadores` `jb1` on((`j`.`equipo_b_jugador1` = `jb1`.`id`))) left join `multigrupos`.`jugadores` `jb2` on((`j`.`equipo_b_jugador2` = `jb2`.`id`))) left join `multigrupos`.`jugadores` `jm` on((`j`.`jugador_mano_id` = `jm`.`id`))) ORDER BY `p`.`fecha_inicio` DESC, `j`.`num_juego` ASC ;

-- --------------------------------------------------------

--
-- Estructura para la vista `historial_por_grupo`
--
DROP TABLE IF EXISTS `historial_por_grupo`;

DROP VIEW IF EXISTS `historial_por_grupo`;
CREATE ALGORITHM=UNDEFINED DEFINER=`domino_app`@`localhost` SQL SECURITY DEFINER VIEW `historial_por_grupo`  AS SELECT `p`.`id` AS `partida_id`, `p`.`grupo_id` AS `grupo_id`, `g`.`nombre` AS `grupo_nombre`, `g`.`logo_url` AS `grupo_logo`, `p`.`fecha_inicio` AS `fecha_inicio`, `p`.`tipo_ronda` AS `tipo_ronda`, `j`.`num_juego` AS `num_juego`, `ja1`.`nombre` AS `jugador_a1`, `ja2`.`nombre` AS `jugador_a2`, `jb1`.`nombre` AS `jugador_b1`, `jb2`.`nombre` AS `jugador_b2`, `j`.`puntos_equipo_a` AS `puntos_equipo_a`, `j`.`puntos_equipo_b` AS `puntos_equipo_b`, `j`.`ganador` AS `ganador`, `j`.`rayas` AS `rayas`, `jm`.`nombre` AS `jugador_mano` FROM (((((((`multigrupos`.`partidas` `p` left join `multigrupos`.`grupos` `g` on((`p`.`grupo_id` = `g`.`id`))) left join `multigrupos`.`juegos` `j` on((`p`.`id` = `j`.`partida_id`))) left join `multigrupos`.`jugadores` `ja1` on((`j`.`equipo_a_jugador1` = `ja1`.`id`))) left join `multigrupos`.`jugadores` `ja2` on((`j`.`equipo_a_jugador2` = `ja2`.`id`))) left join `multigrupos`.`jugadores` `jb1` on((`j`.`equipo_b_jugador1` = `jb1`.`id`))) left join `multigrupos`.`jugadores` `jb2` on((`j`.`equipo_b_jugador2` = `jb2`.`id`))) left join `multigrupos`.`jugadores` `jm` on((`j`.`jugador_mano_id` = `jm`.`id`))) WHERE (`j`.`id` is not null) ORDER BY `p`.`fecha_inicio` DESC, `j`.`num_juego` ASC ;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
