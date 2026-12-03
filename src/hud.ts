// Interfaz 2D: un segundo árbol n-ario dibujado con una cámara ortográfica encima de la escena 3D.
// Coordenadas en pixeles del canvas, con el origen abajo a la izquierda. Todo es WebGL: sin HTML ni DOM.
import { mat3, mat4 } from 'gl-matrix';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  COLORS,
  HUD_CROSSHAIR_SIZE,
  HUD_LABEL_COLOR,
  HUD_MARGIN,
  HUD_PANEL_COLOR,
  HUD_PANEL_HEIGHT,
  HUD_VALUE_COLOR,
} from './constants';
import type { RGBA } from './constants';
import { GLYPH_HEIGHT, GLYPH_WIDTH, fontPixels, glyphRect } from './font';
import { SceneNode, collectDrawables, updateWorldMatrices } from './scene';
import type { Material, Mesh } from './scene';
import { barPixels, createTexture, crosshairPixels, panelPixels } from './textures';
import { LIGHTING, TEXTURE_2D, TEXTURE_UNIT } from './vendor/ff/ff';
import type { FixedFunction } from './vendor/ff/ff';

interface HudTextures {
  font: WebGLTexture;
  panel: WebGLTexture;
  bar: WebGLTexture;
  crosshair: WebGLTexture;
}

/** Lo que la interfaz muestra en este frame. */
export interface HudInfo {
  cameraName: string;
  score: number;
  maxScore: number;
  powerLevel: number;
  showCrosshair: boolean;
}

/** Nodo con un sprite: el cuadrado unitario escalado a w x h pixeles y colocado en (x, y) respecto al padre. */
function sprite(name: string, quad: Mesh, material: Material, x: number, y: number, w: number, h: number): SceneNode {
  const node = new SceneNode(name, quad, material);
  mat4.fromTranslation(node.local, [x, y, 0]);
  mat4.scale(node.local, node.local, [w, h, 1]);
  return node;
}

function group(name: string, x: number, y: number): SceneNode {
  const node = new SceneNode(name);
  mat4.fromTranslation(node.local, [x, y, 0]);
  return node;
}

/** Ancho en pixeles de un texto a cierta escala (sin el espacio sobrante después de la última letra). */
const textWidth = (text: string, scale: number) => (text.length * GLYPH_WIDTH - 1) * scale;

/**
 * Texto: un nodo por letra, cada uno muestra su celda del atlas de la fuente mediante uvRect (matriz de textura).
 * Debajo va una copia oscura desplazada que hace de sombra. align: 0 izquierda, 0.5 centro, 1 derecha.
 */
class HudText {
  readonly node: SceneNode;
  private current = '';

  constructor(
    private quad: Mesh,
    private font: WebGLTexture,
    private scale: number,
    private color: RGBA,
    private align = 0,
  ) {
    this.node = new SceneNode('texto');
  }

  set(text: string): void {
    if (text === this.current) return; // solo se rearma cuando el texto cambia
    this.current = text;
    this.node.children.length = 0;
    const s = this.scale;
    const x0 = -textWidth(text, s) * this.align;
    const shadow: RGBA = [0, 0, 0, 0.6];
    for (const [color, dx, dy] of [[shadow, s, -s], [this.color, 0, 0]] as const) {
      [...text].forEach((ch, i) => {
        if (ch === ' ') return;
        const material: Material = { color, texture: this.font, lit: false, uvRect: glyphRect(ch) };
        this.node.add(sprite(ch, this.quad, material, x0 + i * GLYPH_WIDTH * s + dx, dy, GLYPH_WIDTH * s, GLYPH_HEIGHT * s));
      });
    }
  }
}

export class Hud {
  private readonly root = new SceneNode('interfaz');
  private readonly textures: HudTextures;
  private readonly cameraText: HudText;
  private readonly scoreText: HudText;
  private readonly powerText: HudText;
  private readonly bars: SceneNode[] = [];
  private readonly crosshair: SceneNode;
  private readonly projection = mat4.ortho(mat4.create(), 0, CANVAS_WIDTH, 0, CANVAS_HEIGHT, -1, 1);
  private readonly identity = mat4.create();
  private readonly drawList: SceneNode[] = [];
  private readonly textureMatrix = mat3.create();
  private readonly normalMatrix = mat3.create();

  constructor(private gl: WebGL2RenderingContext, private quad: Mesh) {
    this.textures = {
      font: createTexture(gl, fontPixels(), { nearest: true }),
      panel: createTexture(gl, panelPixels()),
      bar: createTexture(gl, barPixels()),
      crosshair: createTexture(gl, crosshairPixels()),
    };
    const top = CANVAS_HEIGHT - HUD_MARGIN - HUD_PANEL_HEIGHT;
    const panel = (w: number) => sprite('panel', quad, { color: HUD_PANEL_COLOR, texture: this.textures.panel, lit: false }, 0, 0, w, HUD_PANEL_HEIGHT);
    const label = (text: string, align: number) => {
      const t = new HudText(quad, this.textures.font, 2, HUD_LABEL_COLOR, align);
      t.set(text);
      return t.node;
    };

    // Arriba a la izquierda: cámara actual.
    const cameraWidth = 310;
    this.cameraText = new HudText(quad, this.textures.font, 3, HUD_VALUE_COLOR);
    const cameraPanel = group('panel-camara', HUD_MARGIN, top).add(
      panel(cameraWidth),
      placed(label('CAMARA', 0), 14, 46),
      placed(this.cameraText.node, 14, 12),
    );

    // Arriba al centro: puntaje.
    const scoreWidth = 200;
    this.scoreText = new HudText(quad, this.textures.font, 3, HUD_VALUE_COLOR, 0.5);
    const scorePanel = group('panel-puntaje', (CANVAS_WIDTH - scoreWidth) / 2, top).add(
      panel(scoreWidth),
      placed(label('PUNTAJE', 0.5), scoreWidth / 2, 46),
      placed(this.scoreText.node, scoreWidth / 2, 12),
    );

    // Arriba a la derecha: indicador de fuerza (3 barras de altura creciente y el número del nivel).
    const powerWidth = 200;
    this.powerText = new HudText(quad, this.textures.font, 3, HUD_VALUE_COLOR, 1);
    const powerPanel = group('panel-fuerza', CANVAS_WIDTH - HUD_MARGIN - powerWidth, top).add(
      panel(powerWidth),
      placed(label('FUERZA', 0), 14, 46),
      placed(this.powerText.node, powerWidth - 14, 12),
    );
    for (let i = 0; i < 3; i++) {
      const bar = sprite('barra', quad, { color: COLORS.BAR_OFF, texture: this.textures.bar, lit: false }, 14 + i * 34, 12, 26, 12 + i * 10);
      this.bars.push(bar);
      powerPanel.add(bar);
    }

    // Centro: mira, solo en primera persona.
    const c = HUD_CROSSHAIR_SIZE;
    this.crosshair = sprite('mira', quad, { color: [1, 1, 1, 0.9], texture: this.textures.crosshair, lit: false }, (CANVAS_WIDTH - c) / 2, (CANVAS_HEIGHT - c) / 2, c, c);

    this.root.add(cameraPanel, scorePanel, powerPanel, this.crosshair);
  }

  update(info: HudInfo): void {
    this.cameraText.set(info.cameraName);
    this.scoreText.set(`${info.score} / ${info.maxScore}`);
    this.powerText.set(String(info.powerLevel));
    this.bars.forEach((bar, i) => (bar.material!.color = i < info.powerLevel ? COLORS.BAR_ON : COLORS.BAR_OFF));
    this.crosshair.visible = info.showCrosshair;
    updateWorldMatrices(this.root);
  }

  /** Dibuja la interfaz encima de lo que ya hay. Deja el estado de GL y de FF como lo encontró la escena 3D. */
  render(ff: FixedFunction, sceneProjection: mat4): void {
    const gl = this.gl;
    // Cámara ortográfica: proyección en pixeles y vista identidad. No se borra el color: no hay fondo.
    ff.setProjectionMatrix(this.projection);
    ff.setViewMatrix(this.identity);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    // La transparencia mezcla el color; el alfa del canvas se queda en 1 para que la página no se transparente.
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    ff.disable(LIGHTING);
    ff.enable(TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0 + TEXTURE_UNIT);
    gl.bindVertexArray(this.quad.vao);

    for (const node of collectDrawables(this.root, this.drawList)) {
      const material = node.material!;
      gl.bindTexture(gl.TEXTURE_2D, material.texture);
      ff.setColor(material.color);
      const r = material.uvRect;
      if (r) {
        // (u, v) del cuadrado van de 0 a 1: se escalan al tamaño de la celda y se trasladan a su esquina.
        mat3.set(this.textureMatrix, r[2] - r[0], 0, 0, 0, r[3] - r[1], 0, r[0], r[1], 1);
      } else {
        mat3.identity(this.textureMatrix);
      }
      ff.setTextureMatrix(this.textureMatrix);
      ff.setModelMatrix(node.world);
      ff.setNormalMatrix(mat3.normalFromMat4(this.normalMatrix, node.world));
      ff.drawElements(gl.TRIANGLES, node.mesh!.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    gl.bindVertexArray(null);
    ff.setTextureMatrix(mat3.identity(this.textureMatrix));
    ff.disable(TEXTURE_2D);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    ff.setProjectionMatrix(sceneProjection);
  }
}

/** Coloca un nodo existente en (x, y) respecto a su padre. */
function placed(node: SceneNode, x: number, y: number): SceneNode {
  mat4.fromTranslation(node.local, [x, y, 0]);
  return node;
}