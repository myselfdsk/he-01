import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
  DragEndEvent, DragOverlay, DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy,
  useSortable, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { collection, doc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, query, where, orderBy, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../AuthContext';
import toast from 'react-hot-toast';
import { BuilderBlock, Page } from '../types';

// Icons
import {
  ArrowLeft, ArrowRight, Monitor, Tablet, Smartphone,
  Eye, Globe, ChevronDown, Undo2, Redo2, Save, Clock, Plus, GripVertical,
  Trash2, Copy, Component, FileText, Image, Type, Square, Minus, Columns,
  Code, Search, X, Settings, Palette, Layout, ExternalLink,
  Check, History, Calendar, RefreshCw, Upload,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────

interface ComponentDefinition {
  id: string;
  name: string;
  type: string;
  icon: React.ReactNode;
  defaultProps: Record<string, any>;
  category: 'basic' | 'layout' | 'media' | 'components' | 'templates';
}

interface SavedComponent {
  id: string;
  name: string;
  blocks: BuilderBlock[];
}

type DeviceMode = 'desktop' | 'tablet' | 'mobile';
type PublishStatus = 'draft' | 'review' | 'published' | 'scheduled';

// ─── Default Blocks ──────────────────────────────────────────────────────────

let blockIdCounter = Date.now();
const generateBlockId = () => `block_${++blockIdCounter}_${Math.random().toString(36).substr(2, 5)}`;

const defaultComponents: ComponentDefinition[] = [
  { id: 'heading', name: 'Heading', type: 'heading', icon: <Type className="w-4 h-4" />, defaultProps: { level: 2, text: 'Heading Text', textAlign: 'left', color: '#ffffff', fontSize: '2rem', fontWeight: 'bold' }, category: 'basic' },
  { id: 'paragraph', name: 'Paragraph', type: 'paragraph', icon: <FileText className="w-4 h-4" />, defaultProps: { text: 'Click to edit this paragraph text. Add your content here.', textAlign: 'left', color: '#94a3b8', fontSize: '1rem' }, category: 'basic' },
  { id: 'button', name: 'Button', type: 'button', icon: <Square className="w-4 h-4" />, defaultProps: { text: 'Click Me', url: '', variant: 'primary', textAlign: 'center' }, category: 'basic' },
  { id: 'image', name: 'Image', type: 'image', icon: <Image className="w-4 h-4" />, defaultProps: { src: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&q=80&w=800', alt: 'Image', caption: '', objectFit: 'cover' }, category: 'media' },
  { id: 'divider', name: 'Divider', type: 'divider', icon: <Minus className="w-4 h-4" />, defaultProps: { style: 'solid', color: '#ffffff20', width: '100%' }, category: 'basic' },
  { id: 'spacer', name: 'Spacer', type: 'spacer', icon: <Square className="w-4 h-4" />, defaultProps: { height: '40px' }, category: 'layout' },
  { id: 'columns-2', name: '2 Columns', type: 'columns', icon: <Columns className="w-4 h-4" />, defaultProps: { columns: 2, gap: '24px' }, category: 'layout' },
  { id: 'columns-3', name: '3 Columns', type: 'columns', icon: <Columns className="w-4 h-4" />, defaultProps: { columns: 3, gap: '24px' }, category: 'layout' },
  { id: 'custom-html', name: 'Custom HTML', type: 'custom-html', icon: <Code className="w-4 h-4" />, defaultProps: { html: '<div>Custom HTML content here</div>' }, category: 'basic' },
];

const defaultTemplates: ComponentDefinition[] = [
  { id: 'template-hero', name: 'Hero Section', type: 'template', icon: <Layout className="w-4 h-4" />, defaultProps: { blocks: [
    { id: generateBlockId(), type: 'heading', props: { level: 1, text: 'Welcome to Our Platform', textAlign: 'center', color: '#ffffff', fontSize: '3.5rem', fontWeight: 'bold' }, children: [] },
    { id: generateBlockId(), type: 'paragraph', props: { text: 'Discover amazing features and boost your experience with our cutting-edge platform.', textAlign: 'center', color: '#94a3b8', fontSize: '1.2rem' }, children: [] },
    { id: generateBlockId(), type: 'button', props: { text: 'Get Started', url: '', variant: 'primary', textAlign: 'center' }, children: [] },
  ] }, category: 'templates' },
  { id: 'template-features', name: 'Features Section', type: 'template', icon: <Layout className="w-4 h-4" />, defaultProps: { blocks: [
    { id: generateBlockId(), type: 'heading', props: { level: 2, text: 'Our Features', textAlign: 'center', color: '#ffffff', fontSize: '2.5rem', fontWeight: 'bold' }, children: [] },
    { id: generateBlockId(), type: 'paragraph', props: { text: 'Everything you need to succeed in one place.', textAlign: 'center', color: '#94a3b8', fontSize: '1rem' }, children: [] },
  ] }, category: 'templates' },
];

function createBlock(component: ComponentDefinition): BuilderBlock {
  const id = generateBlockId();
  if (component.type === 'template' && component.defaultProps.blocks) {
    return {
      id,
      type: 'template',
      props: { name: component.name },
      children: component.defaultProps.blocks.map((b: BuilderBlock) => ({ ...b, id: generateBlockId() })),
    };
  }
  return { id, type: component.type, props: { ...component.defaultProps }, children: [] };
}

// ─── Render Block Helpers ───────────────────────────────────────────────────

function renderBlockContent(block: BuilderBlock, isSelected: boolean, onUpdate: (id: string, props: Record<string, any>) => void) {
  switch (block.type) {
    case 'heading':
      return (
        <div
          contentEditable
          suppressContentEditableWarning
          onBlur={(e) => onUpdate(block.id, { ...block.props, text: e.currentTarget.innerText })}
          style={{ textAlign: block.props.textAlign || 'left', color: block.props.color || '#ffffff', fontSize: block.props.fontSize || '2rem', fontWeight: block.props.fontWeight || 'bold' }}
          className="outline-none cursor-text"
        >
          {block.props.text || 'Heading'}
        </div>
      );
    case 'paragraph':
      return (
        <div
          contentEditable
          suppressContentEditableWarning
          onBlur={(e) => onUpdate(block.id, { ...block.props, text: e.currentTarget.innerText })}
          style={{ textAlign: block.props.textAlign || 'left', color: block.props.color || '#94a3b8', fontSize: block.props.fontSize || '1rem' }}
          className="outline-none cursor-text"
        >
          {block.props.text || 'Paragraph text'}
        </div>
      );
    case 'button':
      return (
        <div style={{ textAlign: block.props.textAlign || 'center' }}>
          <button
            className={`px-8 py-4 text-xs font-black uppercase tracking-widest rounded-xl transition-all ${
              block.props.variant === 'primary'
                ? 'bg-emerald-500 text-black hover:bg-emerald-400'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            {block.props.text || 'Button'}
          </button>
        </div>
      );
    case 'image':
      return (
        <div className="space-y-2">
          <img
            src={block.props.src || ''}
            alt={block.props.alt || ''}
            className="w-full rounded-xl"
            style={{ objectFit: block.props.objectFit || 'cover', maxHeight: '400px' }}
            onClick={() => {
              const url = prompt('Image URL:', block.props.src || '');
              if (url) onUpdate(block.id, { ...block.props, src: url });
            }}
          />
          {block.props.caption && (
            <p className="text-xs text-white/40 text-center">{block.props.caption}</p>
          )}
        </div>
      );
    case 'divider':
      return <hr style={{ borderColor: block.props.color || '#ffffff20', borderStyle: block.props.style || 'solid', width: block.props.width || '100%' }} className="my-4" />;
    case 'spacer':
      return <div style={{ height: block.props.height || '40px' }} />;
    case 'columns': {
      const colCount = block.props.columns || 2;
      return (
        <div className="flex gap-6" style={{ gap: block.props.gap || '24px' }}>
          {Array.from({ length: colCount }).map((_, i) => (
            <div key={i} className="flex-1 min-h-[60px] bg-white/5 rounded-xl p-4 border border-dashed border-white/10">
              <p className="text-white/20 text-xs font-bold text-center">Column {i + 1}</p>
            </div>
          ))}
        </div>
      );
    }
    case 'custom-html':
      return <div className="text-white/60 text-sm" dangerouslySetInnerHTML={{ __html: block.props.html || '' }} />;
    default:
      return <div className="text-white/40 text-sm">Unknown block: {block.type}</div>;
  }
}

// ─── Sortable Block Item ────────────────────────────────────────────────────

interface SortableBlockProps {
  block: BuilderBlock;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onUpdate: (id: string, props: Record<string, any>) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onSaveAsComponent: (id: string) => void;
  onAddBlock: (id: string, direction: 'before' | 'after') => void;
}

function SortableBlock({ block, isSelected, onSelect, onUpdate, onDuplicate, onDelete, onSaveAsComponent, onAddBlock }: SortableBlockProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} className="relative group">
      {/* Add block above */}
      <div className="absolute -top-3 left-0 right-0 z-20 flex justify-center opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={() => onAddBlock(block.id, 'before')}
          className="w-6 h-6 bg-emerald-500 rounded-full flex items-center justify-center hover:bg-emerald-400 transition-colors shadow-lg shadow-emerald-500/20"
        >
          <Plus className="w-3 h-3 text-black" />
        </button>
      </div>
      {/* Add block below */}
      <div className="absolute -bottom-3 left-0 right-0 z-20 flex justify-center opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={() => onAddBlock(block.id, 'after')}
          className="w-6 h-6 bg-emerald-500 rounded-full flex items-center justify-center hover:bg-emerald-400 transition-colors shadow-lg shadow-emerald-500/20"
        >
          <Plus className="w-3 h-3 text-black" />
        </button>
      </div>

      <div
        onClick={() => onSelect(block.id)}
        className={`relative rounded-xl border-2 transition-all cursor-pointer ${
          isSelected
            ? 'border-emerald-500 bg-emerald-500/5 shadow-lg shadow-emerald-500/10'
            : 'border-transparent hover:border-white/10 bg-transparent'
        } ${isDragging ? 'shadow-2xl shadow-emerald-500/20' : ''}`}
      >
        {/* Drag handle & actions */}
        <div className={`absolute -left-10 top-1/2 -translate-y-1/2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-10 ${isSelected ? 'opacity-100' : ''}`}>
          <button
            {...attributes}
            {...listeners}
            className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg cursor-grab active:cursor-grabbing text-white/40 hover:text-white transition-colors"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className={`absolute -right-10 top-2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-10 ${isSelected ? 'opacity-100' : ''}`}>
          <button onClick={() => onDuplicate(block.id)} className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-white/40 hover:text-white transition-colors" title="Duplicate">
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => onSaveAsComponent(block.id)} className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-white/40 hover:text-emerald-400 transition-colors" title="Save as Component">
            <Component className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => onDelete(block.id)} className="p-1.5 bg-red-500/20 hover:bg-red-500/40 rounded-lg text-red-400 transition-colors" title="Delete">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className={`p-6 ${block.type === 'template' ? 'space-y-4' : ''}`}>
          {block.type === 'template' ? (
            block.children.length > 0 ? (
              block.children.map((child) => (
                <div key={child.id} className="relative">
                  {renderBlockContent(child, false, (_, props) => {
                    const updatedChildren = block.children.map(c => c.id === child.id ? { ...c, props } : c);
                    onUpdate(block.id, { ...block.props, blocks: updatedChildren });
                  })}
                </div>
              ))
            ) : (
              <div className="text-white/20 text-sm text-center py-8 border border-dashed border-white/10 rounded-xl">
                Empty template
              </div>
            )
          ) : (
            renderBlockContent(block, isSelected, onUpdate)
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Draggable Palette Item ──────────────────────────────────────────────────

function PaletteItem({ component, onAdd }: { component: ComponentDefinition; onAdd: (comp: ComponentDefinition) => void }) {
  return (
    <button
      onClick={() => onAdd(component)}
      className="w-full flex items-center gap-3 px-3 py-2.5 bg-white/5 hover:bg-white/10 rounded-xl border border-white/5 hover:border-white/20 transition-all group"
    >
      <div className="w-8 h-8 bg-white/5 rounded-lg flex items-center justify-center text-white/40 group-hover:text-emerald-400 transition-colors">
        {component.icon}
      </div>
      <div className="text-left flex-1 min-w-0">
        <p className="text-xs font-bold text-white/70 group-hover:text-white transition-colors truncate">{component.name}</p>
        <p className="text-[10px] text-white/30 capitalize">{component.category}</p>
      </div>
      <Plus className="w-3.5 h-3.5 text-white/20 group-hover:text-emerald-400 transition-colors flex-shrink-0" />
    </button>
  );
}

// ─── Main PageBuilder Component ──────────────────────────────────────────────

const PageBuilder: React.FC = () => {
  const { pageId } = useParams<{ pageId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  // Page state
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [blocks, setBlocks] = useState<BuilderBlock[]>([]);
  const [status, setStatus] = useState<PublishStatus>('draft');
  const [featuredImage, setFeaturedImage] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [seoKeywords, setSeoKeywords] = useState('');
  const [schedulePublishAt, setSchedulePublishAt] = useState('');
  const [useHeader, setUseHeader] = useState(true);
  const [useFooter, setUseFooter] = useState(true);
  const [docId, setDocId] = useState<string | null>(null);
  const [currentVersion, setCurrentVersion] = useState(1);
  const [isLoading, setIsLoading] = useState(true);

  // UI state
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('desktop');
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'page' | 'seo' | 'design' | 'settings'>('page');
  const [leftTab, setLeftTab] = useState<'elements' | 'components' | 'templates'>('elements');
  const [searchQuery, setSearchQuery] = useState('');

  // Saved components
  const [savedComponents, setSavedComponents] = useState<SavedComponent[]>([]);

  // Undo/Redo
  const [history, setHistory] = useState<BuilderBlock[][]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Autosave
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autosaveStatusRef = useRef<'saved' | 'unsaved' | 'saving'>('saved');
  const [autosaveStatus, _setAutosaveStatus] = useState<'saved' | 'unsaved' | 'saving'>('saved');
  const slugManuallyEdited = useRef(false);
  const setAutosaveStatus = (val: 'saved' | 'unsaved' | 'saving') => {
    autosaveStatusRef.current = val;
    _setAutosaveStatus(val);
  };
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;

  // DnD Sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  // ─── Load page data ────────────────────────────────────────────────────────

  useEffect(() => {
    if (!pageId || pageId === 'new') {
      setTitle('');
      setSlug('');
      setBlocks([]);
      setStatus('draft');
      setFeaturedImage('');
      setSeoTitle('');
      setSeoDescription('');
      setSeoKeywords('');
      setSchedulePublishAt('');
      setUseHeader(true);
      setUseFooter(true);
      setDocId(null);
      setCurrentVersion(1);
      setIsLoading(false);
      pushHistory([]);
      return;
    }
    const loadPage = async () => {
      try {
        const snap = await getDoc(doc(db, 'pages', pageId));
        if (snap.exists()) {
          const data = snap.data();
          setTitle(data.title || '');
          setSlug(data.slug || '');
          setBlocks(data.blocks || []);
          setStatus(data.status || 'draft');
          setFeaturedImage(data.featuredImage || '');
          setSeoTitle(data.seoTitle || '');
          setSeoDescription(data.seoDescription || '');
          setSeoKeywords(data.seoKeywords || '');
          setSchedulePublishAt(data.schedulePublishAt || '');
          setUseHeader(data.useHeader !== false);
          setUseFooter(data.useFooter !== false);
          setDocId(pageId);
          setCurrentVersion(data.version || 1);
          pushHistory(data.blocks || []);
        } else {
          toast.error('Page not found');
          navigate('/admin/pages');
        }
      } catch (err) {
        console.error('Error loading page:', err);
        toast.error('Failed to load page');
      } finally {
        setIsLoading(false);
      }
    };
    loadPage();
  }, [pageId]);

  // ─── History ──────────────────────────────────────────────────────────────

  function pushHistory(newBlocks: BuilderBlock[]) {
    setHistory(prev => {
      const trimmed = prev.slice(0, historyIndex + 1);
      const next = [...trimmed, JSON.parse(JSON.stringify(newBlocks))];
      if (next.length > 50) next.shift();
      return next;
    });
    setHistoryIndex(prev => Math.min(prev + 1, 49));
  }

  function undo() {
    if (historyIndex <= 0) return;
    const newIndex = historyIndex - 1;
    setHistoryIndex(newIndex);
    setBlocks(JSON.parse(JSON.stringify(history[newIndex])));
    setAutosaveStatus('unsaved');
  }

  function redo() {
    if (historyIndex >= history.length - 1) return;
    const newIndex = historyIndex + 1;
    setHistoryIndex(newIndex);
    setBlocks(JSON.parse(JSON.stringify(history[newIndex])));
    setAutosaveStatus('unsaved');
  }

  // ─── Block Operations ──────────────────────────────────────────────────────

  const addBlock = useCallback((component: ComponentDefinition, afterId?: string) => {
    setBlocks(prev => {
      const newBlock = createBlock(component);
      if (!afterId) return [...prev, newBlock];
      const idx = prev.findIndex(b => b.id === afterId);
      if (idx === -1) return [...prev, newBlock];
      const result = [...prev];
      result.splice(idx + 1, 0, newBlock);
      return result;
    });
    setAutosaveStatus('unsaved');
  }, []);

  const addBlockAt = useCallback((id: string, direction: 'before' | 'after') => {
    setBlocks(prev => {
      const idx = prev.findIndex(b => b.id === id);
      if (idx === -1) return prev;
      const dummy: ComponentDefinition = { id: 'paragraph', name: 'Paragraph', type: 'paragraph', icon: <FileText />, defaultProps: { text: 'New paragraph', textAlign: 'left', color: '#94a3b8', fontSize: '1rem' }, category: 'basic' };
      const newBlock = createBlock(dummy);
      const result = [...prev];
      result.splice(direction === 'before' ? idx : idx + 1, 0, newBlock);
      return result;
    });
    setAutosaveStatus('unsaved');
  }, []);

  const updateBlock = useCallback((id: string, props: Record<string, any>) => {
    setBlocks(prev => prev.map(b => b.id === id ? { ...b, props } : b));
    setAutosaveStatus('unsaved');
  }, []);

  const duplicateBlock = useCallback((id: string) => {
    setBlocks(prev => {
      const idx = prev.findIndex(b => b.id === id);
      if (idx === -1) return prev;
      const dup = JSON.parse(JSON.stringify(prev[idx]));
      dup.id = generateBlockId();
      const result = [...prev];
      result.splice(idx + 1, 0, dup);
      return result;
    });
    setAutosaveStatus('unsaved');
  }, []);

  const deleteBlock = useCallback((id: string) => {
    setBlocks(prev => prev.filter(b => b.id !== id));
    setSelectedBlockId(prev => prev === id ? null : prev);
    setAutosaveStatus('unsaved');
  }, []);

  const saveAsComponent = useCallback((id: string) => {
    const block = blocksRef.current.find(b => b.id === id);
    if (!block) return;
    const name = prompt('Component name:', `${block.type} component`);
    if (!name) return;
    const comp: SavedComponent = { id: generateBlockId(), name, blocks: [block] };
    setSavedComponents(prev => [...prev, comp]);
    toast.success(`Saved "${name}" as reusable component`);
  }, []);

  // ─── Auto-save (uses ref to avoid re-triggering on status changes) ────────

  useEffect(() => {
    if (!user) return;
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);

    autosaveTimerRef.current = setTimeout(async () => {
      if (autosaveStatusRef.current === 'saved') return;
      setAutosaveStatus('saving');

      try {
        if (!title.trim()) {
          setAutosaveStatus('unsaved');
          return;
        }
        const html = blocks.map(b => blockToHtml(b)).join('\n');
        const slugVal = slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
        if (!slugVal) {
          setAutosaveStatus('unsaved');
          return;
        }
        const data: any = {
          title,
          slug: slugVal,
          blocks,
          content: html,
          status,
          featuredImage,
          seoTitle,
          seoDescription,
          seoKeywords,
          schedulePublishAt: schedulePublishAt || null,
          useHeader,
          useFooter,
          version: currentVersion,
          updatedAt: serverTimestamp(),
          lastUpdatedBy: user?.uid || 'system',
        };

        if (pageId === 'new' && !docId) {
          const ref = await addDoc(collection(db, 'pages'), { ...data, createdAt: serverTimestamp() });
          setDocId(ref.id);
          window.history.replaceState(null, '', `/admin/page-builder/${ref.id}`);
        } else if (docId) {
          await updateDoc(doc(db, 'pages', docId), data);
        }

        setAutosaveStatus('saved');
      } catch (err) {
        console.error('Autosave error:', err);
        setAutosaveStatus('unsaved');
      }
    }, 2000);

    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [blocks, title, slug, featuredImage, seoTitle, seoDescription, seoKeywords, schedulePublishAt, status, useHeader, useFooter, currentVersion, docId, user, pageId]);

  // Push history when blocks change (debounced)
  const lastBlocksRef = useRef('');
  useEffect(() => {
    const current = JSON.stringify(blocks);
    if (current !== lastBlocksRef.current && !isLoading) {
      lastBlocksRef.current = current;
      const timer = setTimeout(() => pushHistory(blocks), 500);
      return () => clearTimeout(timer);
    }
  }, [blocks, isLoading]);

  // ─── Generate slug from title (unless manually edited) ────────────────────

  useEffect(() => {
    if (pageId === 'new' && !slugManuallyEdited.current) {
      const generated = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      if (generated) setSlug(generated);
    }
  }, [title, pageId]);

  // ─── DnD Handlers ─────────────────────────────────────────────────────────

  function handleDragStart(event: DragStartEvent) {
    setActiveDragId(event.active.id as string);
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setBlocks(prev => {
      const oldIndex = prev.findIndex(b => b.id === active.id);
      const newIndex = prev.findIndex(b => b.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
    setAutosaveStatus('unsaved');
  }

  // ─── Publish Handlers ─────────────────────────────────────────────────────

  async function handlePublish(newStatus: PublishStatus, scheduledDate?: string) {
    const loadingToast = toast.loading(newStatus === 'scheduled' ? 'Scheduling page...' : `Publishing page...`);
    try {
      if (!title.trim()) {
        toast.error('Page title is required', { id: loadingToast });
        return;
      }
      const html = blocks.map(b => blockToHtml(b)).join('\n');
      const slugVal = slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      if (!slugVal) {
        toast.error('Could not generate a valid slug. Please set a title first.', { id: loadingToast });
        return;
      }
      const data: any = {
        title,
        slug: slugVal,
        blocks,
        content: html,
        status: newStatus,
        featuredImage,
        seoTitle: seoTitle || title,
        seoDescription,
        seoKeywords,
        schedulePublishAt: scheduledDate ? new Date(scheduledDate).toISOString() : (newStatus === 'scheduled' ? new Date(Date.now() + 86400000).toISOString() : null),
        useHeader,
        useFooter,
        version: currentVersion,
        updatedAt: serverTimestamp(),
        lastUpdatedBy: user?.uid || 'system',
      };

      if (pageId === 'new' && !docId) {
        const ref = await addDoc(collection(db, 'pages'), { ...data, createdAt: serverTimestamp() });
        setDocId(ref.id);
        window.history.replaceState(null, '', `/admin/page-builder/${ref.id}`);
      } else if (docId) {
        await updateDoc(doc(db, 'pages', docId), data);
      }

      setStatus(newStatus);
      toast.success(newStatus === 'scheduled' ? 'Page scheduled!' : `Page ${newStatus}!`, { id: loadingToast });
      setAutosaveStatus('saved');
    } catch (err: any) {
      console.error('Publish error:', err);
      const message = err?.message || err?.error_description || (typeof err === 'string' ? err : JSON.stringify(err));
      toast.error(`Failed to publish page: ${message}`, { id: loadingToast });
    }
  }

  // ─── Save new version ─────────────────────────────────────────────────────

  async function handleSaveVersion() {
    const loadingToast = toast.loading('Saving version...');
    try {
      const versionData = {
        version: currentVersion + 1,
        blocks,
        content: blocks.map(b => blockToHtml(b)).join('\n'),
        createdAt: serverTimestamp(),
        createdBy: user?.uid || 'system',
      };
      if (docId) {
        const versionsRef = collection(db, 'pages', docId, 'versions');
        await addDoc(versionsRef, versionData);
        await updateDoc(doc(db, 'pages', docId), { version: currentVersion + 1 });
        setCurrentVersion(prev => prev + 1);
        toast.success(`Version ${currentVersion + 1} saved`, { id: loadingToast });
      }
    } catch (err) {
      console.error('Version save error:', err);
      toast.error('Failed to save version', { id: loadingToast });
    }
  }

  // ─── Duplicate page ───────────────────────────────────────────────────────

  async function handleDuplicatePage() {
    const loadingToast = toast.loading('Duplicating page...');
    try {
      const html = blocks.map(b => blockToHtml(b)).join('\n');
      const data = {
        title: `${title} (Copy)`,
        slug: `${slug}-copy`,
        blocks,
        content: html,
        status: 'draft' as const,
        featuredImage,
        seoTitle,
        seoDescription,
        seoKeywords,
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastUpdatedBy: user?.uid || 'system',
      };
      const ref = await addDoc(collection(db, 'pages'), data);
      toast.success('Page duplicated!', { id: loadingToast });
      navigate(`/admin/page-builder/${ref.id}`);
    } catch (err) {
      console.error('Duplicate error:', err);
      toast.error('Failed to duplicate page', { id: loadingToast });
    }
  }

  // ─── Featured image upload ────────────────────────────────────────────────

  const handleFeaturedImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('File is too large. Max 5MB allowed.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1200;
        const MAX_HEIGHT = 1200;
        let width = img.width;
        let height = img.height;
        if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; }
        if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        setFeaturedImage(canvas.toDataURL('image/jpeg', 0.7));
        setAutosaveStatus('unsaved');
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  // ─── Manual Save ──────────────────────────────────────────────────────────

  async function handleSave() {
    const loadingToast = toast.loading('Saving page...');
    try {
      if (!title.trim()) {
        toast.error('Page title is required', { id: loadingToast });
        return;
      }
      const html = blocks.map(b => blockToHtml(b)).join('\n');
      const slugVal = slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      if (!slugVal) {
        toast.error('Could not generate a valid slug.', { id: loadingToast });
        return;
      }
      const data: any = {
        title,
        slug: slugVal,
        blocks,
        content: html,
        status,
        featuredImage,
        seoTitle: seoTitle || title,
        seoDescription,
        seoKeywords,
        schedulePublishAt: schedulePublishAt || null,
        useHeader,
        useFooter,
        version: currentVersion,
        updatedAt: serverTimestamp(),
        lastUpdatedBy: user?.uid || 'system',
      };

      if (pageId === 'new' && !docId) {
        const ref = await addDoc(collection(db, 'pages'), { ...data, createdAt: serverTimestamp() });
        setDocId(ref.id);
        window.history.replaceState(null, '', `/admin/page-builder/${ref.id}`);
      } else if (docId) {
        await updateDoc(doc(db, 'pages', docId), data);
      }

      toast.success('Page saved!', { id: loadingToast });
      setAutosaveStatus('saved');
    } catch (err: any) {
      console.error('Save error:', err);
      toast.error('Failed to save page', { id: loadingToast });
    }
  }

  // ─── Block to HTML ────────────────────────────────────────────────────────

  function blockToHtml(block: BuilderBlock): string {
    switch (block.type) {
      case 'heading':
        return `<${'h' + (block.props.level || 2)} style="text-align:${block.props.textAlign || 'left'};color:${block.props.color || '#ffffff'};font-size:${block.props.fontSize || '2rem'};font-weight:${block.props.fontWeight || 'bold'}">${block.props.text || ''}</${'h' + (block.props.level || 2)}>`;
      case 'paragraph':
        return `<p style="text-align:${block.props.textAlign || 'left'};color:${block.props.color || '#94a3b8'};font-size:${block.props.fontSize || '1rem'}">${block.props.text || ''}</p>`;
      case 'button':
        return `<div style="text-align:${block.props.textAlign || 'center'}"><a href="${block.props.url || '#'}" style="display:inline-block;padding:16px 32px;background:${block.props.variant === 'primary' ? '#10b981' : 'rgba(255,255,255,0.1)'};color:${block.props.variant === 'primary' ? '#000' : '#fff'};border-radius:12px;font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:0.1em;text-decoration:none">${block.props.text || 'Button'}</a></div>`;
      case 'image':
        return `<figure><img src="${block.props.src || ''}" alt="${block.props.alt || ''}" style="width:100%;border-radius:12px;object-fit:${block.props.objectFit || 'cover'};max-height:400px" />${block.props.caption ? `<figcaption style="text-align:center;font-size:12px;color:rgba(255,255,255,0.4)">${block.props.caption}</figcaption>` : ''}</figure>`;
      case 'divider':
        return `<hr style="border-color:${block.props.color || 'rgba(255,255,255,0.125)'};border-style:${block.props.style || 'solid'}" />`;
      case 'spacer':
        return `<div style="height:${block.props.height || '40px'}"></div>`;
      case 'columns': {
        const cols = Array.from({ length: block.props.columns || 2 }).map(() => '<div style="flex:1;min-height:60px"></div>').join('');
        return `<div style="display:flex;gap:${block.props.gap || '24px'}">${cols}</div>`;
      }
      case 'custom-html':
        return block.props.html || '';
      case 'template':
        return block.children.map(c => blockToHtml(c)).join('\n');
      default:
        return '';
    }
  }

  // ─── Filter components ────────────────────────────────────────────────────

  const filteredComponents = useMemo(() => {
    let list: ComponentDefinition[] = [];
    if (leftTab === 'elements') list = defaultComponents.filter(c => c.category !== 'components' && c.category !== 'templates');
    else if (leftTab === 'components') {
      return savedComponents.map(sc => ({
        id: sc.id,
        name: sc.name,
        type: 'template',
        icon: <Component className="w-4 h-4" />,
        defaultProps: { blocks: sc.blocks },
        category: 'components' as const,
      }));
    }
    else if (leftTab === 'templates') list = defaultTemplates;

    if (searchQuery) {
      return list.filter(c => c.name.toLowerCase().includes(searchQuery.toLowerCase()));
    }
    return list;
  }, [leftTab, searchQuery, savedComponents]);

  // ─── Device width ─────────────────────────────────────────────────────────

  const deviceWidth = deviceMode === 'desktop' ? '100%' : deviceMode === 'tablet' ? '768px' : '375px';

  // ─── Loading ──────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="fixed inset-0 bg-[#0a0a0a] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin" />
          <p className="text-white/40 font-bold text-xs uppercase tracking-widest">Loading Page Builder...</p>
        </div>
      </div>
    );
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="fixed inset-0 bg-[#0a0a0a] flex flex-col z-[200]">
      {/* ── Top Toolbar ──────────────────────────────────────────────────────── */}
      <header className="h-14 flex items-center justify-between px-4 bg-[#0a0a0a] border-b border-white/5 flex-shrink-0">
        {/* Left section */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(docId ? '/admin/pages' : '/admin/pages')}
            className="p-2 hover:bg-white/5 rounded-xl text-white/40 hover:text-white transition-colors"
            title="Back to Pages"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="w-px h-6 bg-white/10" />
          <div className="flex items-center gap-2">
            <input
              value={title}
              onChange={e => { setTitle(e.target.value); setAutosaveStatus('unsaved'); }}
              placeholder="Untitled Page"
              className="bg-transparent text-sm font-bold text-white/80 focus:outline-none focus:text-white placeholder:text-white/20 w-48"
            />
            <span className={`flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest ${
              autosaveStatus === 'saved' ? 'text-emerald-500' : autosaveStatus === 'saving' ? 'text-yellow-500' : 'text-white/30'
            }`}>
              {autosaveStatus === 'saved' ? (
                <><Check className="w-3 h-3" /> Saved</>
              ) : autosaveStatus === 'saving' ? (
                <><RefreshCw className="w-3 h-3 animate-spin" /> Saving</>
              ) : (
                <><Clock className="w-3 h-3" /> Unsaved</>
              )}
            </span>
          </div>
        </div>

        {/* Center section */}
        <div className="flex items-center gap-1">
          <button onClick={undo} disabled={historyIndex <= 0} className="p-2 hover:bg-white/5 rounded-lg text-white/40 hover:text-white transition-colors disabled:opacity-20 disabled:cursor-not-allowed" title="Undo">
            <Undo2 className="w-4 h-4" />
          </button>
          <button onClick={redo} disabled={historyIndex >= history.length - 1} className="p-2 hover:bg-white/5 rounded-lg text-white/40 hover:text-white transition-colors disabled:opacity-20 disabled:cursor-not-allowed" title="Redo">
            <Redo2 className="w-4 h-4" />
          </button>
          <div className="w-px h-6 bg-white/10 mx-2" />
          {/* Device preview */}
          {[
            { mode: 'desktop' as DeviceMode, icon: Monitor },
            { mode: 'tablet' as DeviceMode, icon: Tablet },
            { mode: 'mobile' as DeviceMode, icon: Smartphone },
          ].map(({ mode, icon: Icon }) => (
            <button
              key={mode}
              onClick={() => setDeviceMode(mode)}
              className={`p-2 rounded-lg transition-colors ${
                deviceMode === mode ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white hover:bg-white/5'
              }`}
              title={mode.charAt(0).toUpperCase() + mode.slice(1)}
            >
              <Icon className="w-4 h-4" />
            </button>
          ))}
        </div>

        {/* Right section */}
        <div className="flex items-center gap-2">
          {status !== 'published' && (
            <button
              onClick={() => handlePublish('draft')}
              className="px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-white bg-white/5 hover:bg-white/10 rounded-lg transition-all flex items-center gap-1.5"
              title="Save Page as Draft"
            >
              <FileText className="w-3.5 h-3.5" />
              Save Draft
            </button>
          )}
          
          <button
            onClick={() => window.open(`/p/${slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'preview'}${docId ? `?pageId=${docId}` : ''}`, '_blank')}
            className="px-4 py-1.5 text-[10px] font-black uppercase tracking-widest text-white/60 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg transition-all flex items-center gap-1.5"
            title="Preview Page"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>

          {status === 'published' ? (
            <button
              onClick={() => handlePublish('published')}
              className="px-4 py-1.5 text-[10px] font-black uppercase tracking-widest bg-emerald-500 text-black hover:bg-emerald-400 rounded-lg transition-all flex items-center gap-1.5 font-bold"
              title="Update Published Page"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Update
            </button>
          ) : (
            <button
              onClick={() => handlePublish('published')}
              className="px-4 py-1.5 text-[10px] font-black uppercase tracking-widest bg-emerald-500 text-black hover:bg-emerald-400 rounded-lg transition-all flex items-center gap-1.5 font-bold"
              title="Publish Page"
            >
              <Globe className="w-3.5 h-3.5" />
              Publish
            </button>
          )}
        </div>
      </header>

      {/* ── Main Content ─────────────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">
        {/* ── Left Panel: Components Library ────────────────────────────────── */}
        <AnimatePresence mode="wait">
          {leftPanelOpen && (
            <motion.aside
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 280, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="border-r border-white/5 bg-[#0a0a0a] overflow-hidden flex-shrink-0"
            >
              <div className="w-[280px] h-full flex flex-col">
                {/* Panel header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/5">
                  <h3 className="text-[10px] font-black text-white/40 uppercase tracking-widest">Components</h3>
                  <button onClick={() => setLeftPanelOpen(false)} className="p-1 hover:bg-white/5 rounded-lg text-white/30 hover:text-white transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Tabs */}
                <div className="flex gap-1 px-3 py-2 border-b border-white/5">
                  {(['elements', 'components', 'templates'] as const).map(tab => (
                    <button
                      key={tab}
                      onClick={() => setLeftTab(tab)}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all ${
                        leftTab === tab ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white'
                      }`}
                    >
                      {tab === 'elements' ? 'Elements' : tab === 'components' ? 'Saved' : 'Templates'}
                    </button>
                  ))}
                </div>

                {/* Search */}
                <div className="px-3 py-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/20" />
                    <input
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Search components..."
                      className="w-full bg-white/5 border border-white/10 rounded-lg pl-9 pr-3 py-2 text-xs text-white/60 focus:outline-none focus:border-emerald-500/50"
                    />
                  </div>
                </div>

                {/* Component list */}
                <div className="flex-1 overflow-y-auto p-3 space-y-1 custom-scrollbar">
                  {filteredComponents.length === 0 ? (
                    <div className="text-center py-8">
                      <FileText className="w-8 h-8 text-white/10 mx-auto mb-2" />
                      <p className="text-xs text-white/20 font-medium">No components found</p>
                      {leftTab === 'components' && (
                        <p className="text-[10px] text-white/20 mt-1">Select a block and save it as a component</p>
                      )}
                    </div>
                  ) : (
                    filteredComponents.map(comp => (
                      <PaletteItem key={comp.id} component={comp} onAdd={(c) => addBlock(c)} />
                    ))
                  )}
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Toggle left panel button (when closed) */}
        {!leftPanelOpen && (
          <button
            onClick={() => setLeftPanelOpen(true)}
            className="absolute left-0 top-1/2 -translate-y-1/2 z-10 p-1.5 bg-white/5 hover:bg-white/10 rounded-r-lg text-white/30 hover:text-white transition-colors border border-white/5 border-l-0"
          >
            <Layout className="w-4 h-4" />
          </button>
        )}

        {/* ── Center: Canvas ──────────────────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto bg-[#050505] relative custom-scrollbar">
          <div className="min-h-full flex justify-center py-8 px-4">
            <div
              style={{ maxWidth: deviceWidth, width: '100%' }}
              className="bg-[#0a0a0a] rounded-2xl border border-white/5 min-h-[600px] shadow-2xl transition-all duration-300"
            >
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
              >
                <SortableContext items={blocks.map(b => b.id)} strategy={verticalListSortingStrategy}>
                  <div className="p-4 space-y-1">
                    {/* Empty state */}
                    {blocks.length === 0 && (
                      <div className="flex flex-col items-center justify-center py-24 text-center">
                        <div className="w-16 h-16 bg-white/5 rounded-2xl flex items-center justify-center mb-4">
                          <Layout className="w-8 h-8 text-white/20" />
                        </div>
                        <h3 className="text-lg font-bold text-white/40 mb-1">Start Building</h3>
                        <p className="text-sm text-white/20 max-w-xs">
                          Drag and drop components from the left panel to build your page.
                        </p>
                        <div className="flex gap-2 mt-6">
                          {[{ id: 'heading', name: 'Heading', type: 'heading', icon: <Type className="w-4 h-4" />, defaultProps: { level: 2, text: 'New Heading', textAlign: 'left', color: '#ffffff', fontSize: '2rem', fontWeight: 'bold' }, category: 'basic' as const },
                            { id: 'paragraph', name: 'Paragraph', type: 'paragraph', icon: <FileText className="w-4 h-4" />, defaultProps: { text: 'New paragraph', textAlign: 'left', color: '#94a3b8', fontSize: '1rem' }, category: 'basic' as const },
                          ].map(comp => (
                            <button
                              key={comp.id}
                              onClick={() => addBlock(comp)}
                              className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-bold text-white/40 hover:text-white transition-all border border-white/5 hover:border-white/20"
                            >
                              + {comp.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {blocks.map((block) => (
                      <SortableBlock
                        key={block.id}
                        block={block}
                        isSelected={selectedBlockId === block.id}
                        onSelect={setSelectedBlockId}
                        onUpdate={updateBlock}
                        onDuplicate={duplicateBlock}
                        onDelete={deleteBlock}
                        onSaveAsComponent={saveAsComponent}
                        onAddBlock={addBlockAt}
                      />
                    ))}
                  </div>
                </SortableContext>
                <DragOverlay>
                  {activeDragId ? (
                    <div className="bg-white/10 border border-white/20 rounded-xl p-4 shadow-2xl backdrop-blur-xl">
                      <p className="text-white/60 text-sm font-medium">Moving block...</p>
                    </div>
                  ) : null}
                </DragOverlay>
              </DndContext>
            </div>
          </div>
        </div>

        {/* Toggle right panel button (when closed) */}
        {!rightPanelOpen && (
          <button
            onClick={() => setRightPanelOpen(true)}
            className="absolute right-0 top-1/2 -translate-y-1/2 z-10 p-1.5 bg-white/5 hover:bg-white/10 rounded-l-lg text-white/30 hover:text-white transition-colors border border-white/5 border-r-0"
          >
            <Settings className="w-4 h-4" />
          </button>
        )}

        {/* ── Right Panel: Settings ──────────────────────────────────────────── */}
        <AnimatePresence mode="wait">
          {rightPanelOpen && (
            <motion.aside
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 320, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="border-l border-white/5 bg-[#0a0a0a] overflow-hidden flex-shrink-0"
            >
              <div className="w-[320px] h-full flex flex-col">
                {/* Panel header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/5">
                  <h3 className="text-[10px] font-black text-white/40 uppercase tracking-widest">Settings</h3>
                  <button onClick={() => setRightPanelOpen(false)} className="p-1 hover:bg-white/5 rounded-lg text-white/30 hover:text-white transition-colors">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Tabs */}
                <div className="flex gap-1 px-3 py-2 border-b border-white/5">
                  {(['page', 'seo', 'design', 'settings'] as const).map(tab => (
                    <button
                      key={tab}
                      onClick={() => setRightTab(tab)}
                      className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all ${
                        rightTab === tab ? 'bg-white/10 text-white' : 'text-white/40 hover:text-white'
                      }`}
                    >
                      {tab === 'page' ? 'Page' : tab === 'seo' ? 'SEO' : tab === 'design' ? 'Design' : 'Settings'}
                    </button>
                  ))}
                </div>

                {/* Tab content */}
                <div className="flex-1 overflow-y-auto p-4 space-y-5 custom-scrollbar">

                  {/* ── PAGE TAB ───────────────────────────────────────────────── */}
                  {rightTab === 'page' && (
                    <>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Page Title</label>
                        <input
                          value={title}
                          onChange={e => { setTitle(e.target.value); setAutosaveStatus('unsaved'); }}
                          placeholder="Page Title"
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/50"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Slug (URL)</label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-white/20 text-xs">/</span>
                          <input
                            value={slug}
                            onChange={e => { slugManuallyEdited.current = true; setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')); setAutosaveStatus('unsaved'); }}
                            placeholder="page-slug"
                            className="w-full bg-white/5 border border-white/10 rounded-xl pl-7 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/50"
                          />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Featured Image</label>
                        <div className="flex gap-2">
                          <input
                            value={featuredImage}
                            onChange={e => { setFeaturedImage(e.target.value); setAutosaveStatus('unsaved'); }}
                            placeholder="https://example.com/image.jpg"
                            className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/50"
                          />
                          <label className="flex-shrink-0 px-3 py-2.5 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 cursor-pointer transition-colors">
                            <Upload className="w-4 h-4 text-white/40" />
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleFeaturedImageUpload}
                              className="hidden"
                            />
                          </label>
                        </div>
                        {featuredImage && (
                          <img src={featuredImage} alt="Preview" className="w-full h-32 object-cover rounded-xl mt-2" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                        )}
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Status</label>
                        <div className="grid grid-cols-2 gap-2">
                          {(['draft', 'review', 'published', 'scheduled'] as PublishStatus[]).map(s => (
                            <button
                              key={s}
                              onClick={() => setStatus(s)}
                              className={`px-3 py-2 rounded-xl text-[10px] font-bold uppercase tracking-widest transition-all border ${
                                status === s
                                  ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-500'
                                  : 'bg-white/5 border-white/10 text-white/40 hover:border-white/20'
                              }`}
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                      </div>
                      {status === 'scheduled' && (
                        <div className="space-y-2">
                          <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Schedule Date</label>
                          <input
                            type="datetime-local"
                            value={schedulePublishAt ? schedulePublishAt.slice(0, 16) : ''}
                            onChange={e => { setSchedulePublishAt(e.target.value); setAutosaveStatus('unsaved'); }}
                            className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/50"
                          />
                        </div>
                      )}
                      <div className="space-y-3 pt-2 border-t border-white/5">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Layout</label>
                        <label className="flex items-center gap-3 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={useHeader}
                            onChange={e => { setUseHeader(e.target.checked); setAutosaveStatus('unsaved'); }}
                            className="w-4 h-4 rounded border-white/20 bg-white/5 text-emerald-500 focus:ring-emerald-500/50 focus:ring-offset-0 cursor-pointer"
                          />
                          <span className="text-xs text-white/60 group-hover:text-white transition-colors">Show Site Header</span>
                        </label>
                        <label className="flex items-center gap-3 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={useFooter}
                            onChange={e => { setUseFooter(e.target.checked); setAutosaveStatus('unsaved'); }}
                            className="w-4 h-4 rounded border-white/20 bg-white/5 text-emerald-500 focus:ring-emerald-500/50 focus:ring-offset-0 cursor-pointer"
                          />
                          <span className="text-xs text-white/60 group-hover:text-white transition-colors">Show Site Footer</span>
                        </label>
                      </div>
                    </>
                  )}

                  {/* ── SEO TAB ────────────────────────────────────────────────── */}
                  {rightTab === 'seo' && (
                    <>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">SEO Title</label>
                        <input
                          value={seoTitle}
                          onChange={e => { setSeoTitle(e.target.value); setAutosaveStatus('unsaved'); }}
                          placeholder={title || 'Page Title'}
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/50"
                        />
                        <p className="text-[10px] text-white/20">{seoTitle.length || title.length}/60 characters</p>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Meta Description</label>
                        <textarea
                          value={seoDescription}
                          onChange={e => { setSeoDescription(e.target.value); setAutosaveStatus('unsaved'); }}
                          placeholder="Brief description of the page..."
                          rows={3}
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/50 resize-none"
                        />
                        <p className="text-[10px] text-white/20">{seoDescription.length}/160 characters</p>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Keywords</label>
                        <input
                          value={seoKeywords}
                          onChange={e => { setSeoKeywords(e.target.value); setAutosaveStatus('unsaved'); }}
                          placeholder="keyword1, keyword2, keyword3"
                          className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/50"
                        />
                        <p className="text-[10px] text-white/20">Comma-separated keywords</p>
                      </div>
                      <div className="bg-white/5 rounded-xl p-4 space-y-2">
                        <h4 className="text-[10px] font-black text-white/40 uppercase tracking-widest">Preview</h4>
                        <div className="bg-white rounded-lg p-3 space-y-1">
                          <p className="text-blue-600 text-sm font-medium truncate">https://playzone.com/p/{slug || 'page-slug'}</p>
                          <p className="text-blue-800 text-base font-semibold truncate">{seoTitle || title || 'Page Title'}</p>
                          <p className="text-gray-600 text-xs line-clamp-2">{seoDescription || 'Page description...'}</p>
                        </div>
                      </div>
                    </>
                  )}

                  {/* ── DESIGN TAB ─────────────────────────────────────────────── */}
                  {rightTab === 'design' && (
                    <div className="space-y-4">
                      <div className="bg-white/5 rounded-xl p-4 text-center">
                        <Palette className="w-8 h-8 text-white/20 mx-auto mb-2" />
                        <p className="text-xs text-white/40 font-medium">Block Design Settings</p>
                        <p className="text-[10px] text-white/20 mt-1">Select a block on the canvas to edit its design properties</p>
                      </div>
                      {selectedBlockId && (() => {
                        const block = blocks.find(b => b.id === selectedBlockId);
                        if (!block) return null;
                        return (
                          <div className="space-y-3">
                            <h4 className="text-xs font-bold text-white/60">Block: {block.type}</h4>
                            <div className="space-y-2">
                              <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Text Color</label>
                              <div className="flex gap-2">
                                <input
                                  type="color"
                                  value={block.props.color || '#ffffff'}
                                  onChange={e => updateBlock(block.id, { ...block.props, color: e.target.value })}
                                  className="w-10 h-10 rounded-lg bg-transparent border border-white/10 cursor-pointer"
                                />
                                <input
                                  value={block.props.color || '#ffffff'}
                                  onChange={e => updateBlock(block.id, { ...block.props, color: e.target.value })}
                                  className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                                />
                              </div>
                            </div>
                            {(block.type === 'heading' || block.type === 'paragraph') && (
                              <>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Font Size</label>
                                  <input
                                    value={block.props.fontSize || '1rem'}
                                    onChange={e => updateBlock(block.id, { ...block.props, fontSize: e.target.value })}
                                    placeholder="1rem"
                                    className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                                  />
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Text Align</label>
                                  <div className="flex gap-1">
                                    {(['left', 'center', 'right'] as const).map(align => (
                                      <button
                                        key={align}
                                        onClick={() => updateBlock(block.id, { ...block.props, textAlign: align })}
                                        className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all ${
                                          block.props.textAlign === align ? 'bg-emerald-500/20 text-emerald-500' : 'bg-white/5 text-white/40 hover:text-white'
                                        }`}
                                      >
                                        {align}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* ── SETTINGS TAB ───────────────────────────────────────────── */}
                  {rightTab === 'settings' && (
                    <>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Version</label>
                        <div className="flex items-center justify-between bg-white/5 rounded-xl px-4 py-3">
                          <span className="text-sm font-bold text-white">v{currentVersion}</span>
                          <button onClick={handleSaveVersion} className="text-[10px] font-black text-emerald-500 uppercase tracking-widest hover:underline flex items-center gap-1">
                            <Save className="w-3 h-3" /> Save
                          </button>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Actions</label>
                        <div className="space-y-2">
                          <button
                            onClick={handleDuplicatePage}
                            className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-bold text-white/60 hover:text-white transition-all"
                          >
                            <span className="flex items-center gap-2"><Copy className="w-3.5 h-3.5" /> Duplicate Page</span>
                            <ArrowRight className="w-3.5 h-3.5 text-white/20" />
                          </button>
                          <button
                            onClick={() => navigate(`/p/${slug}`)}
                            className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/10 rounded-xl text-xs font-bold text-white/60 hover:text-white transition-all"
                          >
                            <span className="flex items-center gap-2"><ExternalLink className="w-3.5 h-3.5" /> View Live Page</span>
                            <ArrowRight className="w-3.5 h-3.5 text-white/20" />
                          </button>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">Danger Zone</label>
                        <button
                          onClick={async () => {
                            if (confirm('Are you sure you want to delete this page? This cannot be undone.')) {
                              if (docId) {
                                await deleteDoc(doc(db, 'pages', docId));
                                toast.success('Page deleted');
                                navigate('/admin/pages');
                              }
                            }
                          }}
                          className="w-full flex items-center justify-between px-4 py-3 bg-red-500/10 hover:bg-red-500/20 rounded-xl text-xs font-bold text-red-400 transition-all"
                        >
                          <span className="flex items-center gap-2"><Trash2 className="w-3.5 h-3.5" /> Delete Page</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default PageBuilder;
