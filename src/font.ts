// Fuente de pixeles 5x7 para la interfaz. Se guarda en un atlas (textura) de celdas de 8x8 pixeles;
// cada letra se dibuja como un cuadrado que muestra solo su celda gracias a la matriz de textura.
import type { Pixels } from './textures';

// Cada glifo: 7 filas de arriba hacia abajo, '#' = pixel encendido.
const GLYPHS: Record<string, string[]> = {
  A: [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  B: ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '],
  C: [' ### ', '#   #', '#    ', '#    ', '#    ', '#   #', ' ### '],
  D: ['#### ', '#   #', '#   #', '#   #', '#   #', '#   #', '#### '],
  E: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
  F: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#    '],
  G: [' ### ', '#   #', '#    ', '# ###', '#   #', '#   #', ' ####'],
  H: ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  I: [' ### ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  J: ['  ###', '   # ', '   # ', '   # ', '   # ', '#  # ', ' ##  '],
  K: ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'],
  L: ['#    ', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'],
  M: ['#   #', '## ##', '# # #', '# # #', '#   #', '#   #', '#   #'],
  N: ['#   #', '#   #', '##  #', '# # #', '#  ##', '#   #', '#   #'],
  O: [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  P: ['#### ', '#   #', '#   #', '#### ', '#    ', '#    ', '#    '],
  Q: [' ### ', '#   #', '#   #', '#   #', '# # #', '#  # ', ' ## #'],
  R: ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #'],
  S: [' ####', '#    ', '#    ', ' ### ', '    #', '    #', '#### '],
  T: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  '],
  U: ['#   #', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  V: ['#   #', '#   #', '#   #', '#   #', '#   #', ' # # ', '  #  '],
  W: ['#   #', '#   #', '#   #', '# # #', '# # #', '# # #', ' # # '],
  X: ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'],
  Y: ['#   #', '#   #', ' # # ', '  #  ', '  #  ', '  #  ', '  #  '],
  Z: ['#####', '    #', '   # ', '  #  ', ' #   ', '#    ', '#####'],
  '0': [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '],
  '1': ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  '2': [' ### ', '#   #', '    #', '   # ', '  #  ', ' #   ', '#####'],
  '3': ['#####', '   # ', '  #  ', '   # ', '    #', '#   #', ' ### '],
  '4': ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '],
  '5': ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  '6': ['  ## ', ' #   ', '#    ', '#### ', '#   #', '#   #', ' ### '],
  '7': ['#####', '    #', '   # ', '  #  ', ' #   ', ' #   ', ' #   '],
  '8': [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
  '9': [' ### ', '#   #', '#   #', ' ####', '    #', '   # ', ' ##  '],
  ':': ['     ', '  #  ', '  #  ', '     ', '  #  ', '  #  ', '     '],
  '/': ['    #', '    #', '   # ', '  #  ', ' #   ', '#    ', '#    '],
  '-': ['     ', '     ', '     ', '#####', '     ', '     ', '     '],
  '!': ['  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '     ', '  #  '],
  '.': ['     ', '     ', '     ', '     ', '     ', ' ##  ', ' ##  '],
  ' ': ['     ', '     ', '     ', '     ', '     ', '     ', '     '],
};

const CHARS = Object.keys(GLYPHS);
const CELL = 8; // pixeles por celda del atlas
const COLUMNS = 16;
const ROWS = Math.ceil(CHARS.length / COLUMNS);

/** Ancho y alto de una letra en pixeles de la fuente (5 de glifo + 1 de espacio, 7 de glifo + 1 de espacio). */
export const GLYPH_WIDTH = 6;
export const GLYPH_HEIGHT = 8;

/** Arreglo RGBA del atlas: blanco donde hay pixel, transparente en el resto. */
export function fontPixels(): Pixels {
  const width = COLUMNS * CELL;
  const height = ROWS * CELL;
  const data = new Uint8Array(width * height * 4);
  CHARS.forEach((ch, index) => {
    const col = index % COLUMNS;
    const row = Math.floor(index / COLUMNS);
    GLYPHS[ch].forEach((line, lineIndex) => {
      // La fila 0 del glifo es la de arriba; en la textura v crece hacia arriba. Fila 0 de la celda queda vacía.
      const y = row * CELL + (7 - lineIndex);
      for (let x = 0; x < 5; x++) {
        if (line[x] !== '#') continue;
        const i = (y * width + col * CELL + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 255;
      }
    });
  });
  return { width, height, data };
}

/** Rectángulo UV [u0, v0, u1, v1] del glifo dentro del atlas. Los caracteres desconocidos se dibujan como espacio. */
export function glyphRect(ch: string): readonly [number, number, number, number] {
  let index = CHARS.indexOf(ch.toUpperCase());
  if (index < 0) index = CHARS.indexOf(' ');
  const width = COLUMNS * CELL;
  const height = ROWS * CELL;
  const x = (index % COLUMNS) * CELL;
  const y = Math.floor(index / COLUMNS) * CELL;
  return [x / width, y / height, (x + GLYPH_WIDTH) / width, (y + GLYPH_HEIGHT) / height];
}
