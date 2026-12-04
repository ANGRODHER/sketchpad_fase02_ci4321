# Tanque flotante (Fase 2): árbol de escena, texturas y cámaras
 
Un tanque futurista que flota sobre una arena con árboles, flores, cajas y paredes de ladrillo. Se mueve libremente, apunta con su torreta y dispara contra cinco objetivos flotantes y tres torretas enemigas. Todo se dibuja con WebGL2 y el módulo FixedFunction (FF); la interfaz también, sin HTML ni DOM.
 
## Team Sketchpad
 
Angel Rodriguez
 
Alejandro Zambrano
 
## Requisitos
 
- Node.js 18 o superior (probado con Node 24)
- npm
- Un navegador con soporte de WebGL2
 
## Ejecutar
 
1. Instalar las dependencias. 
 
```
npm install
```
 
2. Iniciar el servidor de desarrollo.
 
```
npm run dev
```
 
3. Abrir `http://localhost:5173` en el navegador.
 
## Controles
 
- `W` / `S`: avanzar y retroceder. `A` / `D`: girar el tanque.
- `←` / `→`: girar la torreta. `↑` / `↓`: subir o bajar el cañón.
- `1`, `2`, `3` o `F`: nivel de fuerza (`F` los recorre en ciclo).
- `Espacio`: disparar (solo si la bala está disponible).
- `C`: cambiar de cámara (tercera persona → cenital → primera persona).
- `V`: cambiar el color del tanque (plata, azul, morado, dorado, verde).
- `R`: reiniciar el juego.
 
Mantener una tecla de acción (`Espacio`, `R`, `C`, `V`, `1`, `2`, `3`, `F`) cuenta como una sola pulsación; las teclas de movimiento funcionan de forma continua.
 
## La escena
 
- **Skybox:** un cubo de seis caras con textura que acompaña al tanque, se dibuja primero y sin escribir profundidad.
- **Suelo:** un plano texturizado de 40 × 40. El tanque no puede salir de la arena (±18.5).
- **Billboards cilíndricos:** 4 árboles y 6 flores, siempre de cara al jugador pero verticales (giran solo alrededor del eje Y). Son solo estéticos: no colisionan con el tanque ni con la bala. Como el shader de FF no descarta píxeles transparentes, se dibujan al final, ordenados de lejos a cerca, con mezcla alfa y sin escribir profundidad.
- **Obstáculos (cobertura):** 3 paredes de ladrillo y 6 cajas de madera. Bloquean al tanque y a la bala. Son cajas del tamaño real (`createTiledBoxData` en `src/meshes.ts`) con coordenadas de textura proporcionales a sus medidas, así los ladrillos y las tablas no se estiran. Sus posiciones y tamaños están en `OBSTACLES` (`src/constants.ts`).
- **Objetivos:** 5 esferas flotantes y 3 torretas enemigas que giran hacia el tanque. Destruir cada una suma un punto (8 en total).
 
## Árbol de escena
 
`src/scene.ts` define un árbol n-ario de `SceneNode`. Cada nodo tiene una matriz local (relativa al padre) y una de mundo; `updateWorldMatrices` las calcula con una pila: `mundo(hijo) = mundo(padre) * local(hijo)`. En cada matriz local el orden es traslación, rotación y escala.
 
```
mundo
├─ skybox (6 caras), suelo, cuadrícula, parches bajo las torretas enemigas
├─ billboards ×10 (árboles y flores)
├─ tanque (posición, flotación, rumbo)
│  ├─ casco: caja, nariz (cuña triangular), 4 propulsores (círculos)
│  ├─ anillo (desplazamiento * inclinación * giro) ─ malla triangular
│  └─ torreta (giro ← →): base cilíndrica, cúpula
│     └─ pivote del cañón (elevación ↑ ↓): tubo, boca, punta (origen del disparo y de la cámara en primera persona)
├─ torreta enemiga ×3: base, franja ─ cabeza (gira hacia el tanque) ─ pivote ─ tubo, boca
├─ objetivos ×5
└─ bala, puntos de la trayectoria
```
 
## Anillo triangular
 
El anillo va horizontal, alineado con el casco, y reacciona al movimiento (`updateRing` en `src/main.ts`):
 
- Gira en sentido contrario al giro del tanque y conserva el ángulo al soltar la tecla.
- Se desplaza en sentido opuesto a la velocidad local del tanque (se retrasa al avanzar) y vuelve suavemente a (0, 0) al frenar.
- Se inclina un poco en contra del empuje: al avanzar se levanta su frente, al girar se inclina hacia afuera de la curva.
 
Las constantes `RING_*` de `src/constants.ts` ajustan cuánto se mueve y qué tan rápido responde.
 
## Disparo y física
 
- Mientras no haya un disparo en el aire, la bala reposa en la punta del cañón y lo acompaña. Solo hay una bala a la vez y los disparos son ilimitados.
- El disparo sale de la punta del cañón, en la dirección del tubo (en 3D, ya que el tanque y la torreta giran), con la rapidez del nivel de fuerza elegido: 6, 8 o 10. La elevación del cañón va de −5° a 60°.
- La trayectoria es una parábola con gravedad constante (`GRAVITY = 5`, un valor de juego): `posición(t) = origen + velocidad·t + ½·g·t²`, evaluada directamente en el tiempo de vuelo.
- La bala avanza en pasos fijos de 1/120 s (`SIM_STEP`) con un acumulador, así que un mismo disparo dura lo mismo y cae en el mismo lugar a 30 o a 144 FPS.
- Una línea de puntos muestra la trayectoria prevista y se detiene al chocar con una torreta enemiga o con un obstáculo.
- El disparo termina, y vuelve a estar disponible, cuando la bala toca un objetivo, una torreta enemiga, un obstáculo o el suelo.
 
## Colisiones
 
`intersectAABB(a, b, ejes)` en `src/physics.ts` devuelve la tupla `[colisión, vector]`: si las cajas se solapan en todos los ejes revisados, el vector es el desplazamiento mínimo para sacar `a` de `b` (se elige el eje de menor solape).
 
- **Tanque contra torretas enemigas y obstáculos:** se revisa solo el plano del suelo (`GROUND_AXES`), así que el empuje es siempre en x o z. Como el otro eje sigue avanzando, el tanque se desliza a lo largo de las paredes.
- **Bala contra obstáculos:** la bala se detiene. Contra las torretas enemigas, las destruye. Contra los objetivos esféricos, hay acierto si la distancia entre centros es menor que la suma de los radios.
- **Billboards:** no colisionan.
 
## Interfaz 2D
 
`src/hud.ts` arma un segundo árbol n-ario y lo dibuja después de la escena con una cámara ortográfica en pixeles (`mat4.ortho`), sin borrar el color, así la escena 3D se ve detrás. Arriba a la izquierda muestra la cámara actual, al centro el puntaje, a la derecha el indicador de fuerza, y en primera persona una mira en el centro. Todo usa texturas: los textos salen de un atlas de fuente de pixeles (`src/font.ts`) y cada letra elige su celda con la matriz de textura.
 
## Cámaras
 
- **Tercera persona:** detrás y por encima del tanque, en la dirección en que apunta la torreta.
- **Cenital:** encima del tanque, mirando hacia abajo, con −Z siempre arriba de la pantalla.
- **Primera persona:** desde la punta del cañón, mirando a lo largo del tubo. La bala en reposo no se dibuja en esta cámara, para no tapar la vista.
 
## Game loop
 
Cada cuadro (`frame` en `run`) ejecuta tres pasos en este orden:
 
1. `processInput` convierte las teclas registradas desde el cuadro anterior en una sola estructura `Input`.
2. `update(dt, world)` aplica la entrada (movimiento, giros, fuerza, cámara, color y reinicio), gira las torretas enemigas, recalcula las matrices del árbol de escena, atiende el disparo y avanza el proyectil en pasos fijos de 1/120 s.
3. `render` dibuja el skybox, la escena opaca, los billboards y, por último, la interfaz 2D con la cámara ortográfica.
 
`dt` es el tiempo desde el cuadro anterior, en segundos, limitado a 0.1 s: una pestaña oculta no provoca saltos al volver a mostrarse. Todo movimiento es velocidad por `dt`, así que el tanque avanza igual en una pantalla de 60 Hz que en una de 120 Hz.
 
## Otros comandos
 

| `npm run build`   | Revisa los tipos con `tsc` y compila en `dist/`     |

 
## Estructura del proyecto
 
```
index.html                 estructura de la página
src/main.ts                WebGL, construcción del árbol, entrada, simulación, cámaras y render
src/scene.ts               árbol de escena n-ario y recorrido con pila
src/hud.ts                 interfaz 2D: árbol propio y cámara ortográfica
src/font.ts                fuente de pixeles 5x7 en un atlas
src/textures.ts            texturas generadas por código (caja, ladrillo e interfaz) y carga de imágenes
src/textures/              imágenes PNG: árboles, flores, suelo, tanque, torres enemigas y skybox
src/meshes.ts              caja (también con UV por tamaño), cuña, plano, anillo triangular y cuadrados
src/spheres.ts             esferas (con UV)
src/cylinders.ts           cilindros cerrados (con UV)
src/physics.ts             tiro parabólico, colisiones esfera y AABB, trayectoria
src/constants.ts           medidas, colores, velocidades, posiciones y cámaras
src/vendor/ff/             FF v1.2.0 (solo lectura; no editar)
```
 
## Solución de problemas
 
- **Página en blanco o "WebGL2 is not available."** Activa la aceleración por hardware en el navegador o prueba con otro.
- **El puerto 5173 está en uso.** Cierra el otro proceso o ejecuta `npx vite --port 3000`.
 
## Créditos y recursos
 
### Texturas
 
- **Imágenes PNG de `src/textures/`** (árboles, flores, suelo, tanque, torres enemigas, corrupción y skybox)
 
### Código y herramientas
 
- **FixedFunction (FF) v1.2.0:** módulo del curso.
- **gl-matrix** (licencia MIT), **Vite** y **TypeScript**.
 
### Referencias de la física y del diseño
 
- OpenStax, *College Physics*, sección 3.4 "Projectile Motion": https://openstax.org/books/college-physics/pages/3-4-projectile-motion
- OpenStax, *University Physics Volume 1*, sección 4.3 "Projectile Motion".
- Glenn Fiedler, "Fix Your Timestep": https://new.gafferongames.com/post/fix_your_timestep/
- MDN, "3D collision detection": https://developer.mozilla.org/en-US/docs/Games/Techniques/3D_collision_detection
 
