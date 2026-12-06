'use client';

import { type RefObject, useEffect, useRef } from 'react';
import { type GameState, type Level, type Material, type Platform, type Player, type Seat, type Zone, PLAYER_HEIGHT, PLAYER_WIDTH } from '../lib/game';
import { buildPhotoCutouts, type PhotoCutout } from '../lib/cutouts';
import { objectBounds } from '../lib/object-data';

type PlayfieldProps = {
  level: Level;
  state: RefObject<GameState | null>;
  seat: Seat;
  names: [string, string];
  solo?: boolean;
};

const INK = '#21231D';
const IVORY = '#FFF1D4';
const MINT = '#B9DFBF';
const APRICOT = '#F5AA78';
const AMBER = '#F6D179';
const SEAT_COLORS = [MINT, APRICOT] as const;
const MATERIAL_COLORS: Record<Material, string> = { wood: AMBER, paper: IVORY, ceramic: MINT };
const MAX_VIEW_WIDTH = 960;
const MAX_PIXEL_RATIO = 1.5;

function clamp(value: number, low: number, high: number) {
  return Math.min(Math.max(value, low), Math.max(low, high));
}

function drawPlatform(context: CanvasRenderingContext2D, platform: Platform) {
  const { x, y, width, height } = platform;
  const material = MATERIAL_COLORS[platform.material];
  if (platform.kind === 'oneway') {
    context.save();
    context.strokeStyle = INK;
    context.lineWidth = 7;
    context.setLineDash([12, 5]);
    context.beginPath();
    context.moveTo(x, y + 2);
    context.lineTo(x + width, y + 2);
    context.stroke();
    context.strokeStyle = material;
    context.lineWidth = 3;
    context.stroke();
    context.setLineDash([]);

    const markX = x + width / 2;
    context.beginPath();
    context.moveTo(markX - 5, y - 6);
    context.lineTo(markX, y - 11);
    context.lineTo(markX + 5, y - 6);
    context.strokeStyle = INK;
    context.lineWidth = 5;
    context.stroke();
    context.strokeStyle = material;
    context.lineWidth = 2;
    context.stroke();
    context.restore();
    return;
  }

  context.fillStyle = INK;
  context.globalAlpha = 0.34;
  context.fillRect(x, y + 9, width, Math.max(0, height - 9));
  context.globalAlpha = 1;
  context.fillRect(x - 1, y - 1, width + 2, 10);
  context.fillStyle = material;
  context.fillRect(x, y + 1, width, 5);
}

function drawDoor(context: CanvasRenderingContext2D, zone: Zone, font: string, label: string, cleared: boolean) {
  const x = zone.x + zone.width / 2;
  const width = Math.min(zone.width, 58);
  const height = Math.min(zone.height, 67);
  const y = zone.y + zone.height - height;
  context.fillStyle = INK;
  context.fillRect(x - width / 2, y, width, height);
  context.fillStyle = cleared ? MINT : AMBER;
  context.fillRect(x - width / 2 + 4, y + 4, width - 8, height - 4);
  context.fillStyle = INK;
  context.fillRect(x + width / 5, y + height * 0.58, 4, 9);

  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `700 17px ${font}`;
  const labelWidth = context.measureText(label).width + 14;
  context.fillRect(x - labelWidth / 2, y - 25, labelWidth, 21);
  context.fillStyle = IVORY;
  context.fillText(label, x, y - 14);
}

function drawCheckpoint(context: CanvasRenderingContext2D, zone: Zone, active: boolean) {
  const x = zone.x + zone.width / 2;
  const ground = zone.y + zone.height;
  context.fillStyle = INK;
  context.fillRect(x - 2, ground - 36, 4, 36);
  context.fillRect(x + 2, ground - 36, 22, 15);
  context.fillStyle = active ? MINT : IVORY;
  context.fillRect(x + 3, ground - 34, 19, 11);
}

function shortName(name: string) {
  const letters = Array.from(name);
  return letters.length > 14 ? `${letters.slice(0, 13).join('')}…` : name;
}

function drawReceipt(context: CanvasRenderingContext2D, player: Player, seat: Seat, name: string, font: string, showLabel: boolean) {
  const halfWidth = PLAYER_WIDTH / 2;
  const height = player.braced ? PLAYER_HEIGHT - 9 : PLAYER_HEIGHT;
  const top = -height;
  context.save();
  context.translate(player.x, player.y);
  context.beginPath();
  context.moveTo(-halfWidth, top + 3);
  context.lineTo(-halfWidth + 5, top);
  context.lineTo(halfWidth, top);
  context.lineTo(halfWidth, -1);
  context.lineTo(halfWidth - 4, -4);
  context.lineTo(4, -1);
  context.lineTo(0, -4);
  context.lineTo(-4, -1);
  context.lineTo(-halfWidth + 4, -4);
  context.lineTo(-halfWidth, -1);
  context.closePath();
  context.fillStyle = SEAT_COLORS[seat];
  context.fill();
  context.strokeStyle = INK;
  context.lineWidth = 2.5;
  context.lineJoin = 'round';
  context.stroke();
  context.fillStyle = INK;
  const face = 2 * player.facing;
  context.fillRect(face - 6, top + 7, 3, 5);
  context.fillRect(face + 3, top + 7, 3, 5);
  context.fillRect(-6, top + 17, 12, 2);
  if (!player.braced) context.fillRect(-6, top + 22, 8, 2);

  if (showLabel) {
    const label = shortName(name);
    context.font = `700 14px ${font}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const labelWidth = context.measureText(label).width + 10;
    context.fillRect(-labelWidth / 2, top - 19, labelWidth, 16);
    context.fillStyle = SEAT_COLORS[seat];
    context.fillText(label, 0, top - 10.5);
  }
  context.restore();
}

function drawPartnerMarker(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  seat: Seat,
  name: string,
  font: string,
) {
  if (x > 8 && x < width - 8 && y > 10 && y < height - 8) return;
  context.font = `700 15px ${font}`;
  const label = shortName(name);
  const badgeWidth = Math.min(context.measureText(label).width + 38, width - 12);
  const locationX = clamp(x, badgeWidth / 2 + 6, width - badgeWidth / 2 - 6);
  const locationY = clamp(y, 65, Math.min(height * 0.78, height - 32));
  const angle = Math.atan2(y - locationY, x - locationX);
  context.fillStyle = INK;
  context.fillRect(locationX - badgeWidth / 2, locationY - 12, badgeWidth, 24);
  context.fillStyle = SEAT_COLORS[seat];
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.fillText(label, locationX - badgeWidth / 2 + 25, locationY + 0.5, badgeWidth - 28);
  context.save();
  context.translate(locationX - badgeWidth / 2 + 12, locationY);
  context.rotate(angle);
  context.beginPath();
  context.moveTo(6, 0);
  context.lineTo(-4, 5);
  context.lineTo(-4, -5);
  context.closePath();
  context.fill();
  context.restore();
}

export function Playfield({ level, state, seat, names, solo = false }: PlayfieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [firstName, secondName] = names;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return;

    let animation = 0;
    let previousTime = 0;
    let lastTick = -1;
    let cameraX: number | undefined;
    let cameraY: number | undefined;
    let needsDraw = true;
    let cssWidth = 0;
    let cssHeight = 0;
    let cutouts: PhotoCutout[] = [];
    const partner = seat === 0 ? 1 : 0;
    const playerNames = [firstName, secondName];
    const barlow = getComputedStyle(canvas).getPropertyValue('--font-barlow').trim();
    const font = barlow ? `${barlow}, sans-serif` : 'sans-serif';
    const image = new Image();
    image.onload = () => {
      const built = buildPhotoCutouts(level, image);
      cutouts = built.cutouts;
      if (canvas) {
        canvas.dataset.photoObjects = String(level.objects?.length ?? 0);
        canvas.dataset.photoCutouts = String(cutouts.length);
        canvas.dataset.cutoutAlpha = built.alphaCoverage.toFixed(3);
        const supports = level.platforms.filter((platform) => platform.id.startsWith('object-support-'));
        canvas.dataset.objectSupports = String(supports.length);
        canvas.dataset.objectSupportList = JSON.stringify(supports.map(({ x, y, width }) => ({ x, y, width })));
        canvas.dataset.foregroundObjects = JSON.stringify((level.objects ?? [])
          .filter((object) => object.depth === 'foreground')
          .map((object) => ({ label: object.label, bounds: objectBounds(object) }))
          .filter((object) => object.bounds));
      }
      needsDraw = true;
    };
    image.src = level.image;

    function drawCutouts(context: CanvasRenderingContext2D, cameraX: number, cameraY: number, width: number, height: number, depth: PhotoCutout['object']['depth']) {
      const visible = cutouts
        .filter((cutout) => cutout.object.depth === depth)
        .filter((cutout) => cutout.bounds.x < cameraX + width && cutout.bounds.x + cutout.bounds.width > cameraX
          && cutout.bounds.y < cameraY + height && cutout.bounds.y + cutout.bounds.height > cameraY)
        .sort((a, b) => (a.bounds.y + a.bounds.height) - (b.bounds.y + b.bounds.height));
      for (const cutout of visible) {
        context.drawImage(cutout.canvas, cutout.bounds.x, cutout.bounds.y, cutout.bounds.width, cutout.bounds.height);
      }
    }

    function resize() {
      if (!canvas) return;
      cssWidth = canvas.clientWidth;
      cssHeight = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      canvas.width = Math.max(1, Math.round(cssWidth * ratio));
      canvas.height = Math.max(1, Math.round(cssHeight * ratio));
      needsDraw = true;
    }

    function paint(time: number) {
      if (!canvas || !context) return;
      animation = window.requestAnimationFrame(paint);
      const current = state.current;
      if (cssWidth < 1 || cssHeight < 1) return;
      const scale = Math.max(cssWidth / Math.min(MAX_VIEW_WIDTH, level.width), cssHeight / level.height);
      const width = cssWidth / scale;
      const height = cssHeight / scale;
      const own = current?.players[seat];
      const lookAhead = own ? clamp(own.vx * 0.22, -55, 55) : 0;
      const targetX = clamp((own?.x ?? level.start.x) + lookAhead - width * 0.5, 0, level.width - width);
      const targetY = clamp((own?.y ?? level.start.y) - height * 0.58, 0, level.height - height);
      const delta = previousTime ? Math.min(80, time - previousTime) : 16;
      previousTime = time;

      const settle = 1 - Math.exp(-delta / 95);
      const prevX = cameraX ?? targetX;
      const prevY = cameraY ?? targetY;
      const distanceX = Math.abs(targetX - prevX);
      const distanceY = Math.abs(targetY - prevY);
      cameraX = distanceX < 0.15 || distanceX > width * 0.7 ? targetX : prevX + (targetX - prevX) * settle;
      cameraY = distanceY < 0.15 || distanceY > height * 0.7 ? targetY : prevY + (targetY - prevY) * settle;
      cameraX = clamp(cameraX, 0, level.width - width);
      cameraY = clamp(cameraY, 0, level.height - height);
      if (current) {
        const ownPlayer = current.players[seat];
        canvas.dataset.playerX = ownPlayer.x.toFixed(1);
        canvas.dataset.playerY = ownPlayer.y.toFixed(1);
        canvas.dataset.playerGrounded = ownPlayer.grounded ? '1' : '0';
        canvas.dataset.playerGround = ownPlayer.groundId ?? '';
      }
      canvas.dataset.cameraX = cameraX.toFixed(1);
      canvas.dataset.cameraY = cameraY.toFixed(1);
      canvas.dataset.viewWidth = width.toFixed(1);
      canvas.dataset.viewHeight = height.toFixed(1);
      const tick = current?.tick ?? -1;
      if (!needsDraw && tick === lastTick && prevX === cameraX && prevY === cameraY) return;
      lastTick = tick;
      needsDraw = false;

      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      context.fillStyle = INK;
      context.fillRect(0, 0, width, height);
      if (image.complete && image.naturalWidth) {
        const imageScaleX = image.naturalWidth / level.width;
        const imageScaleY = image.naturalHeight / level.height;
        context.drawImage(image, cameraX * imageScaleX, cameraY * imageScaleY, width * imageScaleX, height * imageScaleY, 0, 0, width, height);
      }
      context.save();
      context.translate(-cameraX, -cameraY);
      drawCutouts(context, cameraX, cameraY, width, height, 'midground');
      for (const platform of level.platforms) {
        if (platform.x < cameraX + width && platform.x + platform.width > cameraX) drawPlatform(context, platform);
      }
      if (level.checkpoint) drawCheckpoint(context, level.checkpoint, current?.checkpointActive ?? false);
      const exitLabel = solo ? 'EXIT' : `EXIT ${current?.goalCount ?? 0}/2`;
      drawDoor(context, level.exit, font, exitLabel, current?.cleared ?? false);
      if (current && !solo) {
        const other = current.players[partner];
        const spread = Math.abs(other.x - current.players[seat].x) > 48 || Math.abs(other.y - current.players[seat].y) > 42;
        drawReceipt(context, other, partner, playerNames[partner], font, spread);
      }
      if (current) {
        drawReceipt(context, current.players[seat], seat, playerNames[seat], font, !solo);
      }
      drawCutouts(context, cameraX, cameraY, width, height, 'foreground');
      context.restore();
      if (current && !solo) {
        const other = current.players[partner];
        drawPartnerMarker(context, other.x - cameraX, other.y - 17 - cameraY, width, height, partner, playerNames[partner], font);
      }
    }

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(canvas);
    if (!observer) window.addEventListener('resize', resize);
    resize();
    animation = window.requestAnimationFrame(paint);

    return () => {
      window.cancelAnimationFrame(animation);
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      image.onload = null;
    };
  }, [level, seat, state, firstName, secondName, solo]);

  return <canvas ref={canvasRef} className="playfield-canvas" role="img" aria-label={`${level.title} platform level`} />;
}
