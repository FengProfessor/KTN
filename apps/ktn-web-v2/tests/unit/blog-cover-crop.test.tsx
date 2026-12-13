// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  BlogCoverCropModal,
  computeCoverDrawRect,
} from '@/features/blog/components/BlogCoverCropModal';

describe('computeCoverDrawRect', () => {
  it('anchors vertical image top/center/bottom accurately in cover mode', () => {
    const topRect = computeCoverDrawRect({
      natW: 800,
      natH: 1200,
      targetW: 1200,
      targetH: 750,
      fitMode: 'cover',
      zoom: 1,
      panX: 0,
      panY: -1,
    });
    expect(topRect.w).toBe(1200);
    expect(topRect.h).toBe(1800);
    expect(topRect.x).toBe(0);
    expect(topRect.y).toBe(0);

    const centerRect = computeCoverDrawRect({
      natW: 800,
      natH: 1200,
      targetW: 1200,
      targetH: 750,
      fitMode: 'cover',
      zoom: 1,
      panX: 0,
      panY: 0,
    });
    expect(centerRect.y).toBe(-525);

    const bottomRect = computeCoverDrawRect({
      natW: 800,
      natH: 1200,
      targetW: 1200,
      targetH: 750,
      fitMode: 'cover',
      zoom: 1,
      panX: 0,
      panY: 1,
    });
    expect(bottomRect.y + bottomRect.h).toBe(750);
  });

  it('scales zoomed image and clamps horizontal pan bounds', () => {
    const leftEdge = computeCoverDrawRect({
      natW: 1600,
      natH: 1000,
      targetW: 1200,
      targetH: 750,
      fitMode: 'cover',
      zoom: 2,
      panX: -1,
      panY: 0,
    });
    expect(leftEdge.w).toBe(2400);
    expect(leftEdge.h).toBe(1500);
    expect(leftEdge.x).toBe(0);

    const rightEdge = computeCoverDrawRect({
      natW: 1600,
      natH: 1000,
      targetW: 1200,
      targetH: 750,
      fitMode: 'cover',
      zoom: 2,
      panX: 1,
      panY: 0,
    });
    expect(rightEdge.x + rightEdge.w).toBe(1200);
  });

  it('fits entire square image without cropping in contain mode', () => {
    const rect = computeCoverDrawRect({
      natW: 1000,
      natH: 1000,
      targetW: 1200,
      targetH: 750,
      fitMode: 'contain',
      zoom: 2,
      panX: 1,
      panY: 1,
    });
    expect(rect).toEqual({ x: 225, y: 0, w: 750, h: 750 });
  });
});

describe('BlogCoverCropModal UI & Canvas Export', () => {
  it('switches aspect ratios, toggles cover/contain modes, triggers use-original, and exports cropped WebP file', async () => {
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const origToBlob = HTMLCanvasElement.prototype.toBlob;

    URL.createObjectURL = vi.fn(() => 'blob:https://khongtunhi.com/cover-preview');
    URL.revokeObjectURL = vi.fn();

    const drawImageSpy = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(
      () =>
        ({
          fillStyle: '',
          fillRect: vi.fn(),
          drawImage: drawImageSpy,
          save: vi.fn(),
          restore: vi.fn(),
        }) as unknown as CanvasRenderingContext2D
    ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.toBlob = vi.fn((cb: BlobCallback, type?: string) => {
      cb(new Blob(['webp-bytes'], { type: type || 'image/webp' }));
    });

    try {
      const sampleFile = new File(['raw-img'], 'Khoa Hoc 16 10.png', { type: 'image/png' });
      const onCancel = vi.fn();
      const onUseOriginal = vi.fn();
      const onApplyCropped = vi.fn();

      render(
        <BlogCoverCropModal
          open
          sourceFile={sampleFile}
          sourceUrl=""
          onCancel={onCancel}
          onUseOriginal={onUseOriginal}
          onApplyCropped={onApplyCropped}
        />
      );

      expect(screen.getByTestId('cover-crop-modal')).toBeTruthy();

      const previewImg = screen.getByAltText('Xem trước ảnh bìa') as HTMLImageElement;
      Object.defineProperty(previewImg, 'naturalWidth', { value: 1600, configurable: true });
      Object.defineProperty(previewImg, 'naturalHeight', { value: 1600, configurable: true });
      fireEvent.load(previewImg);

      // Bấm "Dùng ảnh gốc"
      fireEvent.click(screen.getByTestId('cover-crop-use-original-btn'));
      expect(onUseOriginal).toHaveBeenCalledWith(sampleFile);
      await waitFor(() => {
        expect((screen.getByTestId('cover-crop-apply-btn') as HTMLButtonElement).disabled).toBe(false);
      });

      // Chuyển tỉ lệ sang 1200x630 Facebook/Zalo & bấm Căn phần trên
      fireEvent.click(screen.getByTestId('cover-ratio-og'));
      expect(screen.getByText(/Xuất chuẩn 1200 × 630 px/)).toBeTruthy();

      fireEvent.click(screen.getByTestId('cover-align-top'));
      fireEvent.click(screen.getByTestId('cover-fit-contain'));
      expect(screen.getByText('Màu nền viền 2 bên:')).toBeTruthy();
      fireEvent.click(screen.getByTestId('cover-fit-cover'));

      // Xuất ảnh đã cắt
      fireEvent.click(screen.getByTestId('cover-crop-apply-btn'));
      await waitFor(() => {
        expect(onApplyCropped).toHaveBeenCalledTimes(1);
      });

      const exportedFile = onApplyCropped.mock.calls[0][0] as File;
      expect(exportedFile.name).toBe('khoa-hoc-16-10-1200x630.webp');
      expect(exportedFile.type).toBe('image/webp');
      expect(drawImageSpy).toHaveBeenCalled();
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
      HTMLCanvasElement.prototype.getContext = origGetContext;
      HTMLCanvasElement.prototype.toBlob = origToBlob;
    }
  });
});
