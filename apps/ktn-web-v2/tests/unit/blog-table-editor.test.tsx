// @vitest-environment jsdom
import React from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RichArticleEditor } from '@/features/blog/components/RichArticleEditor';
import {
  ktnApi,
  registerLocalUploadedMediaPreview,
  resolveUploadedMediaUrl,
  restoreRemoteMediaUrlsInHtml,
  restoreRemoteUploadedMediaUrl,
} from '@/services/api/ktnApiClient';

beforeAll(() => {
  if (typeof document !== 'undefined' && !document.elementFromPoint) {
    document.elementFromPoint = () => null;
  }
  if (typeof Range !== 'undefined' && !Range.prototype.getClientRects) {
    Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
    Range.prototype.getBoundingClientRect = () => ({ top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect);
  }
  if (typeof Element !== 'undefined' && !Element.prototype.getClientRects) {
    Element.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
  }
  if (typeof Text !== 'undefined' && !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects) {
    (Text.prototype as unknown as { getClientRects: () => DOMRectList }).getClientRects = () =>
      ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList);
  }
});

function countRowsAndCols(html: string): { rows: number; firstRowCells: number } {
  const trMatches = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi) || [];
  const firstRow = trMatches[0] || '';
  const cellMatches = firstRow.match(/<(th|td)\b[^>]*>/gi) || [];
  return { rows: trMatches.length, firstRowCells: cellMatches.length };
}

describe('RichArticleEditor Multi-Row / Multi-Column Table Builder', () => {
  it('inserts custom multi-row & multi-col tables and adds/deletes multiple rows/columns or deletes table', async () => {
    let latestHtml = '<p>Nội dung mở đầu</p>';
    const onChange = vi.fn((html: string) => {
      latestHtml = html;
    });

    render(
      <RichArticleEditor
        valueHtml={latestHtml}
        isDemoMode
        onChange={onChange}
      />
    );

    const openBtn = await screen.findByTestId('open-table-picker-btn');
    fireEvent.click(openBtn);

    expect(screen.getByTestId('table-picker-modal')).toBeTruthy();

    const rowsInput = screen.getByTestId('table-rows-input') as HTMLInputElement;
    const colsInput = screen.getByTestId('table-cols-input') as HTMLInputElement;
    fireEvent.change(rowsInput, { target: { value: '5' } });
    fireEvent.change(colsInput, { target: { value: '4' } });

    fireEvent.click(screen.getByTestId('confirm-insert-table-btn'));

    await waitFor(() => {
      expect(countRowsAndCols(latestHtml)).toEqual({ rows: 5, firstRowCells: 4 });
    });

    await waitFor(() => {
      expect(screen.getByTestId('active-table-size').textContent).toBe('Bảng 5×4');
    });

    // Đổi số lượng thêm/xóa thành 3 -> bấm + 3 hàng dưới -> thành 8 hàng
    const batchSelect = screen.getByTestId('table-batch-count') as HTMLSelectElement;
    fireEvent.change(batchSelect, { target: { value: '3' } });
    fireEvent.click(screen.getByTestId('table-add-row-after'));

    await waitFor(() => {
      expect(countRowsAndCols(latestHtml).rows).toBe(8);
      expect(screen.getByTestId('active-table-size').textContent).toBe('Bảng 8×4');
    });

    // Đổi số lượng thành 2 -> bấm + 2 cột phải -> thành 6 cột
    fireEvent.change(batchSelect, { target: { value: '2' } });
    fireEvent.click(screen.getByTestId('table-add-col-after'));

    await waitFor(() => {
      expect(countRowsAndCols(latestHtml).firstRowCells).toBe(6);
      expect(screen.getByTestId('active-table-size').textContent).toBe('Bảng 8×6');
    });

    // Xóa 2 hàng (với batch = 2) -> còn 6 hàng; xóa 2 cột -> còn 4 cột
    fireEvent.click(screen.getByTestId('table-delete-row'));
    await waitFor(() => {
      expect(countRowsAndCols(latestHtml).rows).toBe(6);
    });

    fireEvent.click(screen.getByTestId('table-delete-col'));
    await waitFor(() => {
      expect(countRowsAndCols(latestHtml).firstRowCells).toBe(4);
    });

    // Xóa toàn bộ bảng
    fireEvent.click(screen.getByTestId('table-delete-all'));
    await waitFor(() => {
      expect(latestHtml).not.toContain('<table');
    });
  });
});

describe('Blog image upload URL permanence (no blob: leak in contentHtml)', () => {
  it('restores registered blob previews back to permanent CloudFront URLs', () => {
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:https://khongtunhi.com/temp-preview-1');
    URL.revokeObjectURL = vi.fn();

    try {
      const remoteUrl = 'https://d21acfi38wn3iy.cloudfront.net/resource/blog/sample.webp';
      const file = new File(['abc'], 'sample.webp', { type: 'image/webp' });
      registerLocalUploadedMediaPreview(remoteUrl, file);

      const previewUrl = resolveUploadedMediaUrl(remoteUrl);
      expect(previewUrl).toBe('blob:https://khongtunhi.com/temp-preview-1');
      expect(restoreRemoteUploadedMediaUrl(previewUrl)).toBe(remoteUrl);
      expect(
        restoreRemoteMediaUrlsInHtml(`<p>Bài viết</p><img src="${previewUrl}" alt="Ảnh test" />`)
      ).toBe(`<p>Bài viết</p><img src="${remoteUrl}" alt="Ảnh test" />`);
    } finally {
      URL.createObjectURL = originalCreateObjectUrl;
      URL.revokeObjectURL = originalRevokeObjectUrl;
    }
  });

  it('inserts permanent CloudFront URL (never blob:) when uploading and inserting via RichArticleEditor modal', async () => {
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:https://khongtunhi.com/temp-preview-2');
    URL.revokeObjectURL = vi.fn();

    const remoteUrl = 'https://d21acfi38wn3iy.cloudfront.net/resource/blog/test.webp';
    const uploadSpy = vi.spyOn(ktnApi, 'uploadBlogImage').mockImplementation(async (file) => {
      registerLocalUploadedMediaPreview(remoteUrl, file);
      return {
        fileUrl: remoteUrl,
        compressed: true,
        originalBytes: 1024,
        finalBytes: 512,
      };
    });

    try {
      let latestHtml = '<p>Mở bài</p>';
      const { container } = render(
        <RichArticleEditor
          valueHtml={latestHtml}
          isDemoMode={false}
          onChange={(html) => {
            latestHtml = html;
          }}
        />
      );

      fireEvent.click(await screen.findByLabelText('Chèn ảnh'));

      const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
      expect(fileInput).toBeTruthy();

      const fakeFile = new File(['fake-webp'], 'hoc-tieng-trung.webp', { type: 'image/webp' });
      fireEvent.change(fileInput, { target: { files: [fakeFile] } });

      await waitFor(() => {
        expect(uploadSpy).toHaveBeenCalledTimes(1);
      });

      const urlInput = screen.getByPlaceholderText('https://...') as HTMLInputElement;
      await waitFor(() => {
        expect(urlInput.value).toBe(remoteUrl);
      });

      const altInput = screen.getByPlaceholderText('VD: Cô giáo hướng dẫn bé luyện viết chữ Hán') as HTMLInputElement;
      fireEvent.change(altInput, { target: { value: 'Bé học tiếng Trung qua tranh' } });

      fireEvent.click(screen.getByText('Chèn vào bài'));

      await waitFor(() => {
        expect(latestHtml).toContain(remoteUrl);
        expect(latestHtml).not.toContain('blob:');
      });
    } finally {
      uploadSpy.mockRestore();
      URL.createObjectURL = originalCreateObjectUrl;
      URL.revokeObjectURL = originalRevokeObjectUrl;
    }
  });

  it('resizes images, switches wrap layouts, converts to Nửa ảnh – Nửa chữ 2-col block, swaps/resizes ratio, and unwraps cleanly', async () => {
    const cdnUrl = 'https://d21acfi38wn3iy.cloudfront.net/resource/blog/layout-test.webp';
    let latestHtml = '<p>Đoạn mở đầu bài viết</p>';

    render(
      <RichArticleEditor
        valueHtml={latestHtml}
        isDemoMode
        onChange={(html) => {
          latestHtml = html;
        }}
      />
    );

    // Chèn ảnh qua modal mặc định (Đầy khung 100%)
    fireEvent.click(await screen.findByLabelText('Chèn ảnh'));
    fireEvent.change(screen.getByPlaceholderText('https://...'), { target: { value: cdnUrl } });
    fireEvent.change(screen.getByPlaceholderText('VD: Cô giáo hướng dẫn bé luyện viết chữ Hán'), {
      target: { value: 'Cô giáo và bé học chữ Hán' },
    });
    fireEvent.click(screen.getByText('Chèn vào bài'));

    // Chọn NodeView ảnh để mở image-quick-bar
    const imageNodeView = await screen.findByTestId('ktn-image-node-view');
    fireEvent.click(imageNodeView);

    expect(await screen.findByTestId('image-quick-bar')).toBeTruthy();

    // Đổi kích thước 50% và chế độ Ảnh trái · Chữ ôm
    fireEvent.click(screen.getByTestId('img-size-50'));
    fireEvent.click(screen.getByTestId('img-layout-wrap-left'));

    await waitFor(() => {
      expect(latestHtml).toContain('data-ktn-width="50"');
      expect(latestHtml).toContain('data-ktn-layout="wrap-left"');
      expect(latestHtml).toContain('class="ktn-img ktn-img-wrap-left"');
    });

    // Chuyển nhanh thành khối Nửa ảnh · Nửa chữ
    fireEvent.click(screen.getByTestId('img-convert-media-text'));

    await waitFor(() => {
      expect(latestHtml).toContain('data-ktn-media-text="left"');
      expect(latestHtml).toContain('data-ktn-ratio="50"');
      expect(latestHtml).toContain(cdnUrl);
    });

    // Thanh media-text-quick-bar hiện lên: đảo bên sang Chữ trái · Ảnh phải và đổi tỉ lệ 60/40
    expect(await screen.findByTestId('media-text-quick-bar')).toBeTruthy();
    fireEvent.click(screen.getByTestId('media-text-pos-right'));
    fireEvent.click(screen.getByTestId('media-text-ratio-60'));

    await waitFor(() => {
      expect(latestHtml).toContain('data-ktn-media-text="right"');
      expect(latestHtml).toContain('data-ktn-ratio="60"');
    });

    // Tách khối 2 cột về ảnh thường + đoạn văn mà không làm mất ảnh
    fireEvent.click(screen.getByTestId('media-text-unwrap'));

    await waitFor(() => {
      expect(latestHtml).not.toContain('data-ktn-media-text');
      expect(latestHtml).toContain(cdnUrl);
      expect(latestHtml).toContain('Nhập nội dung mô tả cạnh ảnh tại đây...');
    });
  });

  it('aligns selected 100% image left/right via main toolbar and floating image bar with auto-shrink to 60%', async () => {
    const cdnUrl = 'https://d21acfi38wn3iy.cloudfront.net/resource/blog/align-test.webp';
    let latestHtml = '<p>Đoạn mở bài căn lề</p>';

    const { container } = render(
      <RichArticleEditor
        valueHtml={latestHtml}
        isDemoMode
        onChange={(html) => {
          latestHtml = html;
        }}
      />
    );

    fireEvent.click(await screen.findByLabelText('Chèn ảnh'));
    fireEvent.change(screen.getByPlaceholderText('https://...'), { target: { value: cdnUrl } });
    fireEvent.change(screen.getByPlaceholderText('VD: Cô giáo hướng dẫn bé luyện viết chữ Hán'), {
      target: { value: 'Ảnh kiểm tra căn lề trái phải' },
    });
    fireEvent.click(screen.getByText('Chèn vào bài'));

    const imageNodeView = await screen.findByTestId('ktn-image-node-view');
    fireEvent.mouseDown(imageNodeView);
    fireEvent.click(imageNodeView);

    expect(await screen.findByTestId('image-quick-bar')).toBeTruthy();
    expect(await screen.findByTestId('image-floating-bar')).toBeTruthy();

    // Bấm Căn trái trên thanh công cụ chính -> tự thu về 60% và căn trái
    fireEvent.click(screen.getByLabelText('Căn trái'));

    await waitFor(() => {
      expect(latestHtml).toContain('data-ktn-layout="left"');
      expect(latestHtml).toContain('data-ktn-width="60"');
      const wrapper = container.querySelector('[data-ktn-img-wrapper]');
      expect(wrapper?.getAttribute('data-ktn-layout')).toBe('left');
      expect(wrapper?.getAttribute('data-ktn-width')).toBe('60');
    });

    // Bấm Căn phải trên thanh công cụ chính -> đổi sang phải và giữ 60%
    fireEvent.click(screen.getByLabelText('Căn phải'));

    await waitFor(() => {
      expect(latestHtml).toContain('data-ktn-layout="right"');
      expect(latestHtml).toContain('data-ktn-width="60"');
      const wrapper = container.querySelector('[data-ktn-img-wrapper]');
      expect(wrapper?.getAttribute('data-ktn-layout')).toBe('right');
    });

    // Bấm nút Trái / Giữa / Phải trên thanh nổi ngay tại ảnh
    fireEvent.click(screen.getByTestId('float-img-left'));
    await waitFor(() => {
      expect(latestHtml).toContain('data-ktn-layout="left"');
    });

    fireEvent.click(screen.getByTestId('float-img-right'));
    await waitFor(() => {
      expect(latestHtml).toContain('data-ktn-layout="right"');
    });

    fireEvent.click(screen.getByTestId('float-img-center'));
    await waitFor(() => {
      expect(latestHtml).toContain('data-ktn-layout="center"');
    });
  });
});
