// src/components/WhiteboardView.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Plus,
  Trash2,
  MousePointer2,
  Hand,
  Pencil,
  Square,
  Circle,
  ArrowUpRight,
  StickyNote,
  Type,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  Upload,
  CloudUpload,
  CloudDownload,
  Loader2,
  Palette,
  Eraser,
} from 'lucide-react';
import { db, type WhiteboardMeta } from '../db';
import {
  deleteWhiteboardFromDrive,
  loadWhiteboardFromDrive,
  saveWhiteboardToDrive,
} from '../services/googleDriveStorage';

type ToolType =
  | 'select'
  | 'pan'
  | 'pen'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'sticky'
  | 'text';

interface Point {
  x: number;
  y: number;
}

interface BoardElement {
  id: string;
  type: 'pen' | 'rect' | 'ellipse' | 'arrow' | 'sticky' | 'text';
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  strokeWidth: number;
  text?: string;
  points?: Point[]; // Cho nét vẽ tự do (tọa độ world)
}

interface ScenePayload {
  version: 1;
  elements: BoardElement[];
}

const SCENE_CACHE_PREFIX = 'local_notion_wb_scene_v1_';

const PALETTE = [
  '#2c2620',
  '#e46548',
  '#2563eb',
  '#059669',
  '#7c3aed',
  '#d97706',
  '#db2777',
];

const STICKY_BG: Record<string, string> = {
  '#2c2620': '#fef3c7',
  '#e46548': '#fee2e2',
  '#2563eb': '#dbeafe',
  '#059669': '#d1fae5',
  '#7c3aed': '#ede9fe',
  '#d97706': '#fef3c7',
  '#db2777': '#fce7f3',
};

function loadLocalScene(boardId: number): BoardElement[] {
  try {
    const raw = localStorage.getItem(`${SCENE_CACHE_PREFIX}${boardId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<ScenePayload>;
    return Array.isArray(parsed.elements) ? parsed.elements : [];
  } catch {
    return [];
  }
}

function saveLocalScene(boardId: number, elements: BoardElement[]): void {
  try {
    const payload: ScenePayload = { version: 1, elements };
    localStorage.setItem(`${SCENE_CACHE_PREFIX}${boardId}`, JSON.stringify(payload));
  } catch {
    // ignore quota
  }
}

function getElementBounds(el: BoardElement): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  if (el.type === 'pen' && el.points && el.points.length > 0) {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const p of el.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX: minX - 6, minY: minY - 6, maxX: maxX + 6, maxY: maxY + 6 };
  }
  const x1 = el.x;
  const y1 = el.y;
  const x2 = el.x + el.w;
  const y2 = el.y + el.h;
  return {
    minX: Math.min(x1, x2),
    minY: Math.min(y1, y2),
    maxX: Math.max(x1, x2),
    maxY: Math.max(y1, y2),
  };
}

function hitTest(el: BoardElement, wx: number, wy: number): boolean {
  const b = getElementBounds(el);
  const pad = el.type === 'arrow' || el.type === 'pen' ? 10 : 4;
  return (
    wx >= b.minX - pad &&
    wx <= b.maxX + pad &&
    wy >= b.minY - pad &&
    wy <= b.maxY + pad
  );
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const paragraphs = text.split('\n');
  let cursorY = y;
  for (const para of paragraphs) {
    const words = para.split(' ');
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, cursorY);
        line = word;
        cursorY += lineHeight;
      } else {
        line = test;
      }
    }
    ctx.fillText(line, x, cursorY);
    cursorY += lineHeight;
  }
}

interface WhiteboardViewProps {
  theme: 'light' | 'dark';
  initialBoardId?: number | null;
}

export function WhiteboardView({ theme, initialBoardId }: WhiteboardViewProps) {
  const boards =
    useLiveQuery(() =>
      db.whiteboards.orderBy('updatedAt').reverse().toArray()
    ) ?? [];
  const areas = useLiveQuery(() => db.lifeAreas.toArray()) ?? [];

  const [activeBoardId, setActiveBoardId] = useState<number | null>(
    initialBoardId ?? null
  );
  const [tool, setTool] = useState<ToolType>('rect');
  const [color, setColor] = useState<string>('#2563eb');
  const [strokeWidth, setStrokeWidth] = useState<number>(2.5);

  const [elements, setElements] = useState<BoardElement[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [history, setHistory] = useState<BoardElement[][]>([]);
  const [future, setFuture] = useState<BoardElement[][]>([]);

  // Camera (pan + zoom)
  const [camera, setCamera] = useState<{ x: number; y: number; zoom: number }>({
    x: 0,
    y: 0,
    zoom: 1,
  });

  // Trạng thái đồng bộ Drive & UI
  const [syncBusy, setSyncBusy] = useState<'save' | 'load' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingTextValue, setEditingTextValue] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const importJsonRef = useRef<HTMLInputElement | null>(null);

  // Refs tương tác kéo vẽ mượt mà
  const interactionRef = useRef<{
    mode: 'none' | 'draw' | 'pan' | 'drag';
    startScreen: Point;
    startWorld: Point;
    startCamera: { x: number; y: number };
    draftElement: BoardElement | null;
    dragOrigElement: BoardElement | null;
  }>({
    mode: 'none',
    startScreen: { x: 0, y: 0 },
    startWorld: { x: 0, y: 0 },
    startCamera: { x: 0, y: 0 },
    draftElement: null,
    dragOrigElement: null,
  });

  const [draftPreview, setDraftPreview] = useState<BoardElement | null>(null);

  // Đồng bộ khi nhảy tới một bảng trắng cụ thể từ [[link]]
  useEffect(() => {
    if (initialBoardId) {
      setActiveBoardId(initialBoardId);
    }
  }, [initialBoardId]);

  // Tự chọn bảng đầu tiên nếu chưa chọn
  useEffect(() => {
    if (activeBoardId === null && boards.length > 0 && boards[0].id) {
      setActiveBoardId(boards[0].id);
    }
  }, [boards, activeBoardId]);

  const activeBoard: WhiteboardMeta | undefined = useMemo(
    () => boards.find((b) => b.id === activeBoardId),
    [boards, activeBoardId]
  );

  // Nạp scene cục bộ khi đổi bảng trắng
  useEffect(() => {
    if (!activeBoard?.id) {
      setElements([]);
      setTitleDraft('');
      setSelectedId(null);
      return;
    }
    setTitleDraft(activeBoard.title);
    const cached = loadLocalScene(activeBoard.id);
    setElements(cached);
    setHistory([]);
    setFuture([]);
    setSelectedId(null);
    setStatusMsg(null);
    setCamera({ x: 0, y: 0, zoom: 1 });
  }, [activeBoard?.id]);

  // Tự lưu bản cục bộ + cập nhật elementCount vào Dexie
  const commitElements = useCallback(
    (next: BoardElement[], pushHistory = true) => {
      setElements((prev) => {
        if (pushHistory) {
          setHistory((h) => [...h.slice(-39), prev]);
          setFuture([]);
        }
        return next;
      });
      if (activeBoard?.id) {
        saveLocalScene(activeBoard.id, next);
        void db.whiteboards.update(activeBoard.id, {
          elementCount: next.length,
          updatedAt: Date.now(),
        });
      }
    },
    [activeBoard?.id]
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setFuture((f) => [elements, ...f.slice(0, 39)]);
      setElements(previous);
      if (activeBoard?.id) saveLocalScene(activeBoard.id, previous);
      return h.slice(0, -1);
    });
  }, [elements, activeBoard?.id]);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setHistory((h) => [...h.slice(-39), elements]);
      setElements(next);
      if (activeBoard?.id) saveLocalScene(activeBoard.id, next);
      return f.slice(1);
    });
  }, [elements, activeBoard?.id]);

  // Phím tắt Undo / Redo / Delete
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        editingTextId ||
        (e.target instanceof HTMLElement &&
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' ||
          (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        handleRedo();
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedId
      ) {
        e.preventDefault();
        commitElements(elements.filter((el) => el.id !== selectedId));
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingTextId, handleUndo, handleRedo, selectedId, elements, commitElements]);

  const createBoard = async () => {
    const id = await db.whiteboards.add({
      title: `Sơ đồ mới (${boards.length + 1})`,
      areaId: null,
      elementCount: 0,
      updatedAt: Date.now(),
    });
    setActiveBoardId(Number(id));
  };

  const deleteBoard = async (board: WhiteboardMeta) => {
    if (!board.id) return;
    if (!window.confirm(`Xóa bảng trắng "${board.title}"?`)) return;
    localStorage.removeItem(`${SCENE_CACHE_PREFIX}${board.id}`);
    if (board.driveFileId) {
      try {
        await deleteWhiteboardFromDrive(board.driveFileId);
      } catch {
        // Vẫn cho phép xóa cục bộ nếu chưa kết nối Drive
      }
    }
    await db.whiteboards.delete(board.id);
    if (activeBoardId === board.id) {
      setActiveBoardId(null);
    }
  };

  const saveBoardTitle = async () => {
    if (!activeBoard?.id) return;
    const clean = titleDraft.trim() || 'Bảng trắng không tên';
    setTitleDraft(clean);
    await db.whiteboards.update(activeBoard.id, {
      title: clean,
      updatedAt: Date.now(),
    });
  };

  const handleSaveToDrive = async () => {
    if (!activeBoard?.id) return;
    setSyncBusy('save');
    setStatusMsg('Đang lưu bản vẽ lên Google Drive...');
    try {
      const payload: ScenePayload = { version: 1, elements };
      const res = await saveWhiteboardToDrive(
        titleDraft || activeBoard.title,
        JSON.stringify(payload),
        activeBoard.driveFileId
      );
      await db.whiteboards.update(activeBoard.id, {
        driveFileId: res.fileId,
        elementCount: elements.length,
        updatedAt: Date.now(),
      });
      setStatusMsg('✓ Đã lưu JSON lên Google Drive (LocalNotion_Storage/Whiteboards)');
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? `Lỗi: ${err.message}` : 'Không lưu được lên Drive'
      );
    } finally {
      setSyncBusy(null);
    }
  };

  const handleLoadFromDrive = async () => {
    if (!activeBoard?.id || !activeBoard.driveFileId) return;
    setSyncBusy('load');
    setStatusMsg('Đang tải bản vẽ từ Google Drive...');
    try {
      const raw = await loadWhiteboardFromDrive(activeBoard.driveFileId);
      const parsed = JSON.parse(raw) as Partial<ScenePayload>;
      if (!Array.isArray(parsed.elements)) {
        throw new Error('File bản vẽ trên Drive không đúng định dạng.');
      }
      commitElements(parsed.elements);
      setStatusMsg(`✓ Đã tải ${parsed.elements.length} thành phần từ Google Drive`);
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? `Lỗi: ${err.message}` : 'Không tải được từ Drive'
      );
    } finally {
      setSyncBusy(null);
    }
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeBoard?.title || 'whiteboard').replace(/\s+/g, '_')}.png`;
    a.click();
  };

  const handleExportJson = () => {
    const payload: ScenePayload = { version: 1, elements };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(activeBoard?.title || 'whiteboard').replace(/\s+/g, '_')}.whiteboard.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<ScenePayload>;
      if (!Array.isArray(parsed.elements)) {
        throw new Error('File không đúng định dạng bảng trắng.');
      }
      commitElements(parsed.elements);
      setStatusMsg(`✓ Đã nhập ${parsed.elements.length} thành phần từ file JSON`);
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Không thể đọc file JSON'
      );
    }
  };

  // Chuyển tọa độ màn hình -> tọa độ thế giới (world)
  const screenToWorld = useCallback(
    (clientX: number, clientY: number): Point => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return {
        x: (clientX - rect.left - camera.x) / camera.zoom,
        y: (clientY - rect.top - camera.y) / camera.zoom,
      };
    },
    [camera]
  );

  // Vẽ toàn bộ canvas
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width <= 0 || height <= 0) return;

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isDark = theme === 'dark';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Nền bảng trắng
    ctx.fillStyle = isDark ? '#1e1b17' : '#fdfbf6';
    ctx.fillRect(0, 0, width, height);

    // Lưới chấm bi vô cực theo camera
    const gridStep = 28 * camera.zoom;
    if (gridStep >= 10) {
      const offsetX = ((camera.x % gridStep) + gridStep) % gridStep;
      const offsetY = ((camera.y % gridStep) + gridStep) % gridStep;
      ctx.fillStyle = isDark ? 'rgba(200,168,112,0.16)' : 'rgba(124,113,98,0.22)';
      for (let gx = offsetX; gx < width; gx += gridStep) {
        for (let gy = offsetY; gy < height; gy += gridStep) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    ctx.save();
    ctx.translate(camera.x, camera.y);
    ctx.scale(camera.zoom, camera.zoom);

    const drawList = draftPreview ? [...elements, draftPreview] : elements;

    for (const el of drawList) {
      ctx.save();
      ctx.strokeStyle = el.color;
      ctx.fillStyle = el.color;
      ctx.lineWidth = el.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (el.type === 'pen' && el.points && el.points.length > 0) {
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (let i = 1; i < el.points.length; i++) {
          ctx.lineTo(el.points[i].x, el.points[i].y);
        }
        ctx.stroke();
      } else if (el.type === 'rect') {
        const bx = Math.min(el.x, el.x + el.w);
        const by = Math.min(el.y, el.y + el.h);
        const bw = Math.abs(el.w);
        const bh = Math.abs(el.h);
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 10);
        ctx.fill();
        ctx.stroke();
        if (el.text) {
          ctx.fillStyle = isDark ? '#ece6db' : '#2c2620';
          ctx.font = '600 14px "Be Vietnam Pro", sans-serif';
          ctx.textBaseline = 'top';
          drawWrappedText(ctx, el.text, bx + 12, by + 12, Math.max(40, bw - 24), 20);
        }
      } else if (el.type === 'ellipse') {
        const cx = el.x + el.w / 2;
        const cy = el.y + el.h / 2;
        const rx = Math.max(2, Math.abs(el.w) / 2);
        const ry = Math.max(2, Math.abs(el.h) / 2);
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (el.text) {
          ctx.fillStyle = isDark ? '#ece6db' : '#2c2620';
          ctx.font = '600 14px "Be Vietnam Pro", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(el.text, cx, cy);
        }
      } else if (el.type === 'arrow') {
        const x1 = el.x;
        const y1 = el.y;
        const x2 = el.x + el.w;
        const y2 = el.y + el.h;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        const angle = Math.atan2(y2 - y1, x2 - x1);
        const headLen = 12 + el.strokeWidth;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - headLen * Math.cos(angle - Math.PI / 6),
          y2 - headLen * Math.sin(angle - Math.PI / 6)
        );
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - headLen * Math.cos(angle + Math.PI / 6),
          y2 - headLen * Math.sin(angle + Math.PI / 6)
        );
        ctx.stroke();
      } else if (el.type === 'sticky') {
        const bx = Math.min(el.x, el.x + el.w);
        const by = Math.min(el.y, el.y + el.h);
        const bw = Math.max(120, Math.abs(el.w));
        const bh = Math.max(90, Math.abs(el.h));
        ctx.shadowColor = 'rgba(0,0,0,0.12)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = STICKY_BG[el.color] || '#fef3c7';
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 10);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = el.color;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#2c2620';
        ctx.font = '600 13.5px "Be Vietnam Pro", sans-serif';
        ctx.textBaseline = 'top';
        drawWrappedText(
          ctx,
          el.text || 'Nhấp đúp để viết note...',
          bx + 12,
          by + 12,
          bw - 24,
          19
        );
      } else if (el.type === 'text') {
        ctx.fillStyle = el.color === '#2c2620' && isDark ? '#ece6db' : el.color;
        ctx.font = '700 17px "Be Vietnam Pro", sans-serif';
        ctx.textBaseline = 'top';
        drawWrappedText(
          ctx,
          el.text || 'Chữ mới',
          el.x,
          el.y,
          Math.max(160, Math.abs(el.w) || 260),
          24
        );
      }

      // Khung chọn màu xanh nét đứt
      if (el.id === selectedId) {
        const b = getElementBounds(el);
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 1.5 / camera.zoom;
        ctx.setLineDash([5 / camera.zoom, 4 / camera.zoom]);
        ctx.strokeRect(
          b.minX - 6,
          b.minY - 6,
          b.maxX - b.minX + 12,
          b.maxY - b.minY + 12
        );
      }
      ctx.restore();
    }

    ctx.restore();
  }, [elements, draftPreview, selectedId, camera, theme]);

  useEffect(() => {
    renderCanvas();
  }, [renderCanvas]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => renderCanvas());
    ro.observe(container);
    return () => ro.disconnect();
  }, [renderCanvas]);

  // Xử lý chuột trên Canvas
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeBoard?.id) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const world = screenToWorld(e.clientX, e.clientY);

    if (tool === 'pan' || e.button === 1) {
      interactionRef.current = {
        mode: 'pan',
        startScreen: { x: e.clientX, y: e.clientY },
        startWorld: world,
        startCamera: { x: camera.x, y: camera.y },
        draftElement: null,
        dragOrigElement: null,
      };
      return;
    }

    if (tool === 'select') {
      const hit = [...elements].reverse().find((el) => hitTest(el, world.x, world.y));
      setSelectedId(hit ? hit.id : null);
      if (hit) {
        interactionRef.current = {
          mode: 'drag',
          startScreen: { x: e.clientX, y: e.clientY },
          startWorld: world,
          startCamera: { x: camera.x, y: camera.y },
          draftElement: null,
          dragOrigElement: JSON.parse(JSON.stringify(hit)) as BoardElement,
        };
      }
      return;
    }

    if (tool === 'sticky') {
      const el: BoardElement = {
        id: `el-${Date.now()}`,
        type: 'sticky',
        x: world.x - 85,
        y: world.y - 60,
        w: 170,
        h: 120,
        color,
        strokeWidth: 1.5,
        text: 'Ghi chú mới...',
      };
      commitElements([...elements, el]);
      setSelectedId(el.id);
      setEditingTextId(el.id);
      setEditingTextValue('');
      setTool('select');
      return;
    }

    if (tool === 'text') {
      const el: BoardElement = {
        id: `el-${Date.now()}`,
        type: 'text',
        x: world.x,
        y: world.y,
        w: 220,
        h: 32,
        color,
        strokeWidth: 2,
        text: 'Tiêu đề / Ý chính',
      };
      commitElements([...elements, el]);
      setSelectedId(el.id);
      setEditingTextId(el.id);
      setEditingTextValue('');
      setTool('select');
      return;
    }

    // Các công cụ vẽ kéo thả: pen, rect, ellipse, arrow
    const draft: BoardElement = {
      id: `el-${Date.now()}`,
      type: tool,
      x: world.x,
      y: world.y,
      w: 0,
      h: 0,
      color,
      strokeWidth,
      points: tool === 'pen' ? [world] : undefined,
    };

    interactionRef.current = {
      mode: 'draw',
      startScreen: { x: e.clientX, y: e.clientY },
      startWorld: world,
      startCamera: { x: camera.x, y: camera.y },
      draftElement: draft,
      dragOrigElement: null,
    };
    setDraftPreview(draft);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const inter = interactionRef.current;
    if (inter.mode === 'none') return;

    if (inter.mode === 'pan') {
      const dx = e.clientX - inter.startScreen.x;
      const dy = e.clientY - inter.startScreen.y;
      setCamera((c) => ({
        ...c,
        x: inter.startCamera.x + dx,
        y: inter.startCamera.y + dy,
      }));
      return;
    }

    const world = screenToWorld(e.clientX, e.clientY);

    if (inter.mode === 'drag' && inter.dragOrigElement) {
      const dx = world.x - inter.startWorld.x;
      const dy = world.y - inter.startWorld.y;
      const orig = inter.dragOrigElement;
      const moved: BoardElement =
        orig.type === 'pen' && orig.points
          ? {
              ...orig,
              points: orig.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
            }
          : { ...orig, x: orig.x + dx, y: orig.y + dy };
      setElements((prev) => prev.map((el) => (el.id === moved.id ? moved : el)));
      return;
    }

    if (inter.mode === 'draw' && inter.draftElement) {
      const d = inter.draftElement;
      const updated: BoardElement =
        d.type === 'pen'
          ? { ...d, points: [...(d.points || []), world] }
          : { ...d, w: world.x - d.x, h: world.y - d.y };
      inter.draftElement = updated;
      setDraftPreview(updated);
    }
  };

  const handlePointerUp = () => {
    const inter = interactionRef.current;
    if (inter.mode === 'draw' && inter.draftElement) {
      const el = inter.draftElement;
      const hasSize =
        el.type === 'pen'
          ? (el.points?.length || 0) >= 2
          : Math.hypot(el.w, el.h) >= 8;
      if (hasSize) {
        commitElements([...elements, el]);
        setSelectedId(el.id);
      }
      setDraftPreview(null);
    } else if (inter.mode === 'drag' && inter.dragOrigElement) {
      // Lưu lịch sử kéo thả
      commitElements(elements, true);
    }
    inter.mode = 'none';
    inter.draftElement = null;
    inter.dragOrigElement = null;
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    const hit = [...elements].reverse().find((el) => hitTest(el, world.x, world.y));
    if (hit && ['rect', 'ellipse', 'sticky', 'text'].includes(hit.type)) {
      setSelectedId(hit.id);
      setEditingTextId(hit.id);
      setEditingTextValue(hit.text || '');
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setCamera((c) => {
      const nextZoom = Math.min(3, Math.max(0.25, Number((c.zoom * factor).toFixed(2))));
      return { ...c, zoom: nextZoom };
    });
  };

  const commitInlineText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTextId) return;
    const next = elements.map((el) =>
      el.id === editingTextId ? { ...el, text: editingTextValue } : el
    );
    commitElements(next);
    setEditingTextId(null);
  };

  const tools: Array<{ id: ToolType; label: string; icon: React.ReactNode }> = [
    { id: 'select', label: 'Chọn / Di chuyển', icon: <MousePointer2 size={15} /> },
    { id: 'pan', label: 'Kéo mặt phẳng', icon: <Hand size={15} /> },
    { id: 'pen', label: 'Bút tự do', icon: <Pencil size={15} /> },
    { id: 'rect', label: 'Khối chữ nhật', icon: <Square size={15} /> },
    { id: 'ellipse', label: 'Hình tròn/Elip', icon: <Circle size={15} /> },
    { id: 'arrow', label: 'Mũi tên nối', icon: <ArrowUpRight size={15} /> },
    { id: 'sticky', label: 'Giấy dán Note', icon: <StickyNote size={15} /> },
    { id: 'text', label: 'Viết chữ', icon: <Type size={15} /> },
  ];

  return (
    <div className="wb-layout">
      {/* Cột trái: Danh sách bảng trắng */}
      <aside className="wb-sidebar">
        <div className="wb-sidebar-header">
          <h3>
            <Palette size={16} /> Bảng trắng
          </h3>
          <button type="button" className="cal-btn primary" onClick={() => void createBoard()}>
            <Plus size={13} /> Mới
          </button>
        </div>

        <div className="wb-list">
          {boards.length === 0 ? (
            <p className="muted-hint" style={{ fontSize: 12.5 }}>
              Chưa có sơ đồ nào. Bấm &quot;+ Mới&quot; để tạo bảng trắng vô cực đầu tiên.
            </p>
          ) : (
            boards.map((b) => (
              <div
                key={b.id}
                className={`wb-list-item ${b.id === activeBoardId ? 'active' : ''}`}
                onClick={() => b.id && setActiveBoardId(b.id)}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="wb-item-title">{b.title}</div>
                  <div className="wb-item-sub">
                    {b.elementCount ?? 0} khối
                    {b.driveFileId ? ' · ☁️ Drive' : ' · Cục bộ'}
                  </div>
                </div>
                <button
                  type="button"
                  className="todo-del-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    void deleteBoard(b);
                  }}
                  title="Xóa bảng trắng"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Cột phải: Vùng vẽ vô cực */}
      <div className="wb-stage">
        {!activeBoard ? (
          <div className="empty-state">
            <Palette size={40} />
            <p>Vẽ sơ đồ tư duy, kiến trúc hệ thống hoặc ghi chú trực quan không giới hạn.</p>
            <button type="button" className="btn-next-pill" onClick={() => void createBoard()}>
              <Plus size={15} /> Tạo bảng trắng đầu tiên
            </button>
          </div>
        ) : (
          <>
            {/* Thanh tiêu đề & đồng bộ Drive */}
            <div className="wb-top-bar">
              <input
                type="text"
                className="wb-title-input"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => void saveBoardTitle()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />

              <select
                className="task-mini-select"
                value={activeBoard.areaId ? String(activeBoard.areaId) : ''}
                onChange={(e) =>
                  activeBoard.id &&
                  void db.whiteboards.update(activeBoard.id, {
                    areaId: e.target.value ? Number(e.target.value) : null,
                    updatedAt: Date.now(),
                  })
                }
              >
                <option value="">Mảng cuộc sống...</option>
                {areas.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.icon} {a.name}
                  </option>
                ))}
              </select>

              <div className="wb-sync-actions">
                <button
                  type="button"
                  className="cal-btn primary"
                  disabled={syncBusy !== null}
                  onClick={() => void handleSaveToDrive()}
                  title="Lưu toàn bộ bản vẽ JSON lên Google Drive (không tốn dung lượng Firestore)"
                >
                  {syncBusy === 'save' ? <Loader2 size={13} /> : <CloudUpload size={13} />}
                  <span>Lưu Drive</span>
                </button>

                {activeBoard.driveFileId && (
                  <button
                    type="button"
                    className="cal-btn"
                    disabled={syncBusy !== null}
                    onClick={() => void handleLoadFromDrive()}
                    title="Tải bản vẽ từ Google Drive về máy này"
                  >
                    {syncBusy === 'load' ? <Loader2 size={13} /> : <CloudDownload size={13} />}
                    <span>Tải từ Drive</span>
                  </button>
                )}

                <button
                  type="button"
                  className="cal-btn"
                  onClick={handleExportPng}
                  title="Xuất ảnh PNG"
                >
                  <Download size={13} /> PNG
                </button>

                <button
                  type="button"
                  className="cal-btn"
                  onClick={handleExportJson}
                  title="Xuất file JSON"
                >
                  JSON
                </button>

                <input
                  ref={importJsonRef}
                  type="file"
                  accept=".json"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleImportJson(e)}
                />
                <button
                  type="button"
                  className="cal-btn"
                  onClick={() => importJsonRef.current?.click()}
                  title="Nhập file JSON bảng trắng"
                >
                  <Upload size={13} />
                </button>
              </div>
            </div>

            {/* Thanh công cụ vẽ */}
            <div className="wb-toolbar">
              <div className="wb-tool-group">
                {tools.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`wb-tool-btn ${tool === t.id ? 'active' : ''}`}
                    onClick={() => setTool(t.id)}
                    title={t.label}
                  >
                    {t.icon}
                  </button>
                ))}
              </div>

              <div className="wb-divider" />

              <div className="wb-color-group">
                {PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`area-color-dot ${color === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => {
                      setColor(c);
                      if (selectedId) {
                        commitElements(
                          elements.map((el) =>
                            el.id === selectedId ? { ...el, color: c } : el
                          )
                        );
                      }
                    }}
                  />
                ))}
                <select
                  className="task-mini-select"
                  value={strokeWidth}
                  onChange={(e) => setStrokeWidth(Number(e.target.value))}
                  title="Độ dày nét"
                >
                  <option value={1.5}>Mảnh</option>
                  <option value={2.5}>Vừa</option>
                  <option value={4.5}>Đậm</option>
                </select>
              </div>

              <div className="wb-divider" />

              <div className="wb-tool-group">
                <button
                  type="button"
                  className="wb-tool-btn"
                  disabled={history.length === 0}
                  onClick={handleUndo}
                  title="Hoàn tác (Ctrl+Z)"
                >
                  <Undo2 size={15} />
                </button>
                <button
                  type="button"
                  className="wb-tool-btn"
                  disabled={future.length === 0}
                  onClick={handleRedo}
                  title="Làm lại (Ctrl+Y)"
                >
                  <Redo2 size={15} />
                </button>
                {selectedId && (
                  <button
                    type="button"
                    className="wb-tool-btn danger"
                    onClick={() => {
                      commitElements(elements.filter((el) => el.id !== selectedId));
                      setSelectedId(null);
                    }}
                    title="Xóa khối đang chọn (Delete)"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className="wb-tool-btn"
                  onClick={() => {
                    if (
                      elements.length > 0 &&
                      window.confirm('Xóa sạch tất cả nét vẽ trên bảng trắng này?')
                    ) {
                      commitElements([]);
                      setSelectedId(null);
                    }
                  }}
                  title="Xóa sạch bảng"
                >
                  <Eraser size={15} />
                </button>
              </div>

              <div className="wb-zoom-group">
                <button
                  type="button"
                  className="wb-tool-btn"
                  onClick={() =>
                    setCamera((c) => ({
                      ...c,
                      zoom: Math.max(0.25, Number((c.zoom - 0.15).toFixed(2))),
                    }))
                  }
                  title="Thu nhỏ"
                >
                  <ZoomOut size={14} />
                </button>
                <span className="wb-zoom-label">
                  {Math.round(camera.zoom * 100)}%
                </span>
                <button
                  type="button"
                  className="wb-tool-btn"
                  onClick={() =>
                    setCamera((c) => ({
                      ...c,
                      zoom: Math.min(3, Number((c.zoom + 0.15).toFixed(2))),
                    }))
                  }
                  title="Phóng to"
                >
                  <ZoomIn size={14} />
                </button>
                <button
                  type="button"
                  className="wb-tool-btn"
                  onClick={() => setCamera({ x: 0, y: 0, zoom: 1 })}
                  title="Về tâm (100%)"
                >
                  <RotateCcw size={13} />
                </button>
              </div>
            </div>

            {/* Hộp nhập chữ nhanh khi nhấp đúp vào khối / sticky / text */}
            {editingTextId && (
              <form className="wb-inline-text-bar" onSubmit={commitInlineText}>
                <input
                  type="text"
                  className="modal-input"
                  autoFocus
                  placeholder="Nhập nội dung chữ cho khối (Enter để lưu)..."
                  value={editingTextValue}
                  onChange={(e) => setEditingTextValue(e.target.value)}
                />
                <button type="submit" className="cal-btn primary">
                  Lưu chữ
                </button>
                <button
                  type="button"
                  className="cal-btn"
                  onClick={() => setEditingTextId(null)}
                >
                  Đóng
                </button>
              </form>
            )}

            {statusMsg && <div className="wb-status-strip">{statusMsg}</div>}

            {/* Mặt phẳng Canvas vô cực */}
            <div ref={containerRef} className="wb-canvas-wrap">
              <canvas
                ref={canvasRef}
                className={`wb-canvas tool-${tool}`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onDoubleClick={handleDoubleClick}
                onWheel={handleWheel}
              />
              <div className="wb-canvas-tip">
                Mẹo: Nhấp đúp vào hình khối / giấy dán để ghi chữ · Cuộn chuột để phóng to/thu nhỏ · Chọn ✋ để kéo mặt phẳng.
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
