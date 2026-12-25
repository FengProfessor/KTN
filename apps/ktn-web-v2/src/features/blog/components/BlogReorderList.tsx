import React, { useMemo, useState } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  GripVertical,
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  Star,
  Check,
  X,
} from 'lucide-react';
import type { KtnBlogPost } from '@/types/ktn.types';
import { BLOG_CATEGORY_LABELS, BLOG_CATEGORY_OPTIONS, BLOG_STATUS_META } from '../blogConstants';

interface BlogReorderListProps {
  posts: KtnBlogPost[];
  isSaving: boolean;
  onSaveOrder: (orderedIds: string[]) => Promise<void>;
  onTogglePin: (post: KtnBlogPost) => void;
  onExit: () => void;
}

interface SortableRowProps {
  post: KtnBlogPost;
  index: number;
  total: number;
  disableDrag: boolean;
  onMoveStep: (postId: string, delta: -1 | 1) => void;
  onMoveTop: (postId: string) => void;
  onTogglePin: (post: KtnBlogPost) => void;
}

const SortablePostRow: React.FC<SortableRowProps> = ({
  post,
  index,
  total,
  disableDrag,
  onMoveStep,
  onMoveTop,
  onTogglePin,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: post.id,
    disabled: disableDrag,
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const statusMeta = BLOG_STATUS_META[post.status] || BLOG_STATUS_META.draft;

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-testid={`reorder-row-${post.id}`}
      className={`flex flex-col gap-2.5 rounded-2xl border bg-white p-3 shadow-2xs sm:flex-row sm:items-center sm:justify-between ${
        isDragging ? 'z-20 border-red-400 shadow-lg ring-2 ring-red-200' : 'border-stone-200'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          disabled={disableDrag}
          title="Giữ và kéo lên xuống để đổi vị trí"
          aria-label="Giữ và kéo để sắp xếp"
          className="flex h-11 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-500 hover:bg-stone-100 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-40"
        >
          <GripVertical className="h-5 w-5" />
        </button>

        <span className="inline-flex h-8 min-w-[36px] shrink-0 items-center justify-center rounded-xl bg-red-800 px-2 text-xs font-extrabold text-white">
          #{index + 1}
        </span>

        {post.coverImageUrl ? (
          <img
                        loading="lazy"
                        decoding="async"
            src={post.coverImageUrl}
            alt={post.coverImageAlt || post.title}
            className="hidden h-12 w-16 shrink-0 rounded-lg border border-stone-200 object-cover sm:block"
          />
        ) : null}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {post.featured && (
              <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-800">
                <Star className="h-3 w-3 fill-gray-700 text-gray-700" />
                Ghim đầu
              </span>
            )}
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-700">
              {BLOG_CATEGORY_LABELS[post.category] || post.category}
            </span>
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.bg} ${statusMeta.text} ${statusMeta.border}`}
            >
              {statusMeta.label}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-xs font-bold text-gray-900 sm:text-sm">
            {post.title}
          </p>
        </div>
      </div>

      {/* Nút bấm 1 chạm cho người không quen kéo chuột */}
      <div className="flex flex-wrap items-center justify-end gap-1.5 pl-11 sm:pl-0">
        <button
          type="button"
          onClick={() => onTogglePin(post)}
          title={post.featured ? 'Bỏ ghim đầu trang' : 'Ghim bài lên đầu trang'}
          className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold transition-colors ${
            post.featured
              ? 'border-gray-300 bg-gray-100 text-gray-900 hover:bg-gray-200'
              : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
          }`}
        >
          <Star className={`h-3.5 w-3.5 ${post.featured ? 'fill-gray-700 text-gray-700' : 'text-gray-400'}`} />
          <span>{post.featured ? 'Đang ghim' : 'Ghim đầu'}</span>
        </button>

        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMoveTop(post.id)}
          title="Đưa lên vị trí số 1"
          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-35"
        >
          <ChevronsUp className="h-3.5 w-3.5" />
          <span>Lên đầu</span>
        </button>

        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMoveStep(post.id, -1)}
          title="Đưa lên 1 bậc"
          aria-label="Đưa lên 1 bậc"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-35"
        >
          <ArrowUp className="h-4 w-4" />
        </button>

        <button
          type="button"
          disabled={index >= total - 1}
          onClick={() => onMoveStep(post.id, 1)}
          title="Đưa xuống 1 bậc"
          aria-label="Đưa xuống 1 bậc"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-35"
        >
          <ArrowDown className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export const BlogReorderList: React.FC<BlogReorderListProps> = ({
  posts,
  isSaving,
  onSaveOrder,
  onTogglePin,
  onExit,
}) => {
  const [orderedPosts, setOrderedPosts] = useState<KtnBlogPost[]>(() => posts);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [isDirty, setIsDirty] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 140, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const visiblePosts = useMemo(() => {
    if (categoryFilter === 'all') return orderedPosts;
    return orderedPosts.filter((p) => p.category === categoryFilter);
  }, [orderedPosts, categoryFilter]);

  // Khi lọc theo chuyên mục mà người dùng đổi thứ tự, giữ nguyên vị trí tương đối của các bài thuộc chuyên mục khác
  const applyFilteredReorder = (nextVisible: KtnBlogPost[]) => {
    if (categoryFilter === 'all') {
      setOrderedPosts(nextVisible);
    } else {
      let ptr = 0;
      const merged = orderedPosts.map((p) => {
        if (p.category === categoryFilter) {
          const item = nextVisible[ptr];
          ptr += 1;
          return item || p;
        }
        return p;
      });
      setOrderedPosts(merged);
    }
    setIsDirty(true);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = visiblePosts.findIndex((p) => p.id === active.id);
    const newIndex = visiblePosts.findIndex((p) => p.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    applyFilteredReorder(arrayMove(visiblePosts, oldIndex, newIndex));
  };

  const handleMoveStep = (postId: string, delta: -1 | 1) => {
    const idx = visiblePosts.findIndex((p) => p.id === postId);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= visiblePosts.length) return;
    applyFilteredReorder(arrayMove(visiblePosts, idx, nextIdx));
  };

  const handleMoveTop = (postId: string) => {
    const idx = visiblePosts.findIndex((p) => p.id === postId);
    if (idx <= 0) return;
    applyFilteredReorder(arrayMove(visiblePosts, idx, 0));
  };

  return (
    <div data-testid="blog-reorder-mode" className="space-y-3">
      <div className="rounded-xl border border-gray-200 bg-gray-50 p-3.5 text-xs text-gray-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-bold text-sm text-gray-900">Chế độ sắp xếp thứ tự bài trên trang Cẩm nang</p>
            <p className="mt-0.5 text-gray-600">
              Giữ vào nút <strong>⋮⋮</strong> để kéo lên xuống, hoặc bấm nút{' '}
              <strong>Lên đầu / ↑ / ↓</strong> cho nhanh. Bài có nhãn <strong>Ghim đầu</strong> sẽ luôn đứng ở vị trí nổi bật.
            </p>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-gray-800 hover:bg-gray-100"
          >
            <X className="h-3.5 w-3.5" />
            Thoát sắp xếp
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[32px] rounded-full px-3 text-xs font-bold ${
              categoryFilter === 'all'
                ? 'bg-red-700 text-white'
                : 'border border-gray-200 bg-white text-gray-700'
            }`}
          >
            Tất cả ({orderedPosts.length})
          </button>
          {BLOG_CATEGORY_OPTIONS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryFilter(c.id)}
              className={`min-h-[32px] rounded-full px-3 text-xs font-bold ${
                categoryFilter === c.id
                  ? 'bg-red-700 text-white'
                  : 'border border-gray-200 bg-white text-gray-700'
              }`}
            >
              {c.shortLabel}
            </button>
          ))}
        </div>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext
          items={visiblePosts.map((p) => p.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-2">
            {visiblePosts.map((post, idx) => (
              <SortablePostRow
                key={post.id}
                post={post}
                index={idx}
                total={visiblePosts.length}
                disableDrag={isSaving}
                onMoveStep={handleMoveStep}
                onMoveTop={handleMoveTop}
                onTogglePin={onTogglePin}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {isDirty && (
        <div
          data-testid="reorder-save-bar"
          className="sticky bottom-16 z-30 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-white/95 p-3 shadow-lg backdrop-blur-md lg:bottom-4"
        >
          <p className="text-xs font-bold text-stone-800">
            Bạn vừa thay đổi thứ tự bài viết — nhớ bấm Lưu để cập nhật lên web nhé.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => {
                setOrderedPosts(posts);
                setIsDirty(false);
              }}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
            >
              Hủy thay đổi
            </button>
            <button
              type="button"
              data-testid="save-reorder-btn"
              disabled={isSaving}
              onClick={async () => {
                await onSaveOrder(orderedPosts.map((p) => p.id));
                setIsDirty(false);
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-red-800 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-red-900 disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              {isSaving ? 'Đang lưu...' : 'Lưu thứ tự mới'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
