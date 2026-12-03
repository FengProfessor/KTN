import React, { useRef, useState } from 'react';
import {
  FileCode2,
  FileText,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  DownloadCloud,
} from 'lucide-react';
import type { KtnBlogLayoutWidth, KtnBlogRenderMode } from '@/types/ktn.types';
import { ktnApi } from '@/services/api/ktnApiClient';
import {
  importBlogFile,
  parseHtmlDocumentForBlog,
  type ImportedBlogDocument,
} from '../htmlImportUtils';

export interface BlogFileImportApplyPayload {
  doc: ImportedBlogDocument;
  layoutWidth: KtnBlogLayoutWidth;
  bodyOnlyPreserveSeo: boolean;
}

interface BlogFileImportModalProps {
  open: boolean;
  isEditingExisting: boolean;
  onClose: () => void;
  onApply: (payload: BlogFileImportApplyPayload) => void;
}

export const BlogFileImportModal: React.FC<BlogFileImportModalProps> = ({
  open,
  isEditingExisting,
  onClose,
  onApply,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceTab, setSourceTab] = useState<'file' | 'paste'>('file');
  const [mode, setMode] = useState<KtnBlogRenderMode>('scoped_html');
  const [layoutWidth, setLayoutWidth] = useState<KtnBlogLayoutWidth>('standard');
  const [bodyOnlyPreserveSeo, setBodyOnlyPreserveSeo] = useState<boolean>(isEditingExisting);
  const [rawHtmlInput, setRawHtmlInput] = useState('');
  const [parsing, setParsing] = useState(false);
  const [uploadingAssets, setUploadingAssets] = useState(false);
  const [mirroringExternal, setMirroringExternal] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [parsedDoc, setParsedDoc] = useState<ImportedBlogDocument | null>(null);

  if (!open) return null;

  const uploadLocalImagesInDoc = async (doc: ImportedBlogDocument): Promise<ImportedBlogDocument> => {
    if (!doc.localImagesToUpload.length) return doc;
    setUploadingAssets(true);
    let nextHtml = doc.contentHtml;
    let nextCover = doc.coverImageUrl;

    try {
      for (let i = 0; i < doc.localImagesToUpload.length; i += 1) {
        const img = doc.localImagesToUpload[i];
        setStatusMsg(`Đang tối ưu và tải ảnh lên máy chủ KTN (${i + 1}/${doc.localImagesToUpload.length})...`);
        if (!img.blob) continue;
        const f = new File([img.blob], img.fileName || `image-${i + 1}.png`, {
          type: img.blob.type || 'image/png',
        });
        const uploaded = await ktnApi.uploadBlogImage(f, img.alt);
        nextHtml = nextHtml.split(img.placeholderId).join(uploaded.fileUrl);
        if (!nextCover) nextCover = uploaded.fileUrl;
      }
      return {
        ...doc,
        contentHtml: nextHtml,
        coverImageUrl: nextCover,
        localImagesToUpload: [],
      };
    } finally {
      setUploadingAssets(false);
      setStatusMsg('');
    }
  };

  const handleFilePicked = async (file: File) => {
    setErrorMsg('');
    setParsedDoc(null);
    setParsing(true);
    try {
      const initialDoc = await importBlogFile(file, mode, (msg) => setStatusMsg(msg));
      const finalDoc = await uploadLocalImagesInDoc(initialDoc);
      setParsedDoc(finalDoc);
    } catch (err) {
      setErrorMsg((err as Error).message || 'Không thể đọc tệp vừa chọn.');
    } finally {
      setParsing(false);
      setStatusMsg('');
    }
  };

  const handleParsePastedHtml = async () => {
    if (!rawHtmlInput.trim()) {
      setErrorMsg('Vui lòng dán mã HTML vào ô bên trên.');
      return;
    }
    setErrorMsg('');
    setParsing(true);
    try {
      const initialDoc = await parseHtmlDocumentForBlog(rawHtmlInput, { mode });
      const finalDoc = await uploadLocalImagesInDoc(initialDoc);
      setParsedDoc(finalDoc);
    } catch (err) {
      setErrorMsg((err as Error).message || 'Không thể phân tích mã HTML.');
    } finally {
      setParsing(false);
    }
  };

  const handleMirrorExternalImages = async () => {
    if (!parsedDoc || !parsedDoc.externalImageUrls.length) return;
    setMirroringExternal(true);
    setErrorMsg('');
    let nextHtml = parsedDoc.contentHtml;
    let nextCover = parsedDoc.coverImageUrl;
    const remaining: string[] = [];

    try {
      for (let i = 0; i < parsedDoc.externalImageUrls.length; i += 1) {
        const extUrl = parsedDoc.externalImageUrls[i];
        setStatusMsg(`Đang chép ảnh ngoài về máy chủ KTN (${i + 1}/${parsedDoc.externalImageUrls.length})...`);
        try {
          const res = await ktnApi.mirrorBlogImage(extUrl, parsedDoc.title);
          if (res?.ok && res.fileUrl) {
            nextHtml = nextHtml.split(extUrl).join(res.fileUrl);
            if (nextCover === extUrl || !nextCover) nextCover = res.fileUrl;
          } else {
            remaining.push(extUrl);
          }
        } catch {
          remaining.push(extUrl);
        }
      }
      setParsedDoc({
        ...parsedDoc,
        contentHtml: nextHtml,
        coverImageUrl: nextCover,
        externalImageUrls: remaining,
      });
    } finally {
      setMirroringExternal(false);
      setStatusMsg('');
    }
  };

  return (
    <div
      data-testid="blog-file-import-modal"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-900/60 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Nhập bài viết từ tệp HTML, Word, ZIP hoặc Markdown"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-stone-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <div>
            <h2 className="text-base font-bold text-stone-900">Nhập bài viết từ tệp có sẵn</h2>
            <p className="text-xs text-stone-500">Hỗ trợ .html, .zip (HTML kèm ảnh/CSS), Word (.docx) và Markdown (.md)</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Chọn chế độ hiển thị */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setMode('editorial')}
              className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                mode === 'editorial'
                  ? 'border-red-700 bg-red-50/40'
                  : 'border-stone-200 bg-white hover:bg-stone-50'
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm text-stone-900">
                <FileText className="w-4 h-4 text-red-700" />
                Chuẩn bài viết KTN
              </div>
              <p className="mt-1 text-xs text-stone-600">
                Tự đồng bộ phông chữ, mục lục và màu sắc chuẩn KTN. Phù hợp bài kiến thức SEO.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode('scoped_html')}
              className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                mode === 'scoped_html'
                  ? 'border-red-700 bg-red-50/40'
                  : 'border-stone-200 bg-white hover:bg-stone-50'
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm text-stone-900">
                <FileCode2 className="w-4 h-4 text-red-700" />
                Giữ thiết kế riêng (.html / .zip)
              </div>
              <p className="mt-1 text-xs text-stone-600">
                Giữ nguyên bảng biểu, hộp màu, thẻ nổi bật từ file HTML nhưng tự đóng khung an toàn.
              </p>
            </button>
          </div>

          {mode === 'scoped_html' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs">
              <span className="font-semibold text-stone-700">Độ rộng khung bài viết trên máy tính:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLayoutWidth('standard')}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    layoutWidth === 'standard' ? 'bg-stone-900 text-white' : 'bg-white border border-stone-200 text-stone-700'
                  }`}
                >
                  Tiêu chuẩn (780px)
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutWidth('wide')}
                  className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                    layoutWidth === 'wide' ? 'bg-stone-900 text-white' : 'bg-white border border-stone-200 text-stone-700'
                  }`}
                >
                  Mở rộng (1040px)
                </button>
              </div>
            </div>
          )}

          {/* Chọn nguồn tải tệp hay dán mã HTML */}
          <div className="flex items-center gap-2 border-b border-stone-200 pb-2">
            <button
              type="button"
              onClick={() => setSourceTab('file')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                sourceTab === 'file' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              Tải tệp từ máy tính
            </button>
            <button
              type="button"
              onClick={() => setSourceTab('paste')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                sourceTab === 'paste' ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              Dán mã HTML trực tiếp
            </button>
          </div>

          {sourceTab === 'file' ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) handleFilePicked(f);
              }}
              className="border-2 border-dashed border-stone-300 hover:border-stone-500 rounded-xl p-6 text-center cursor-pointer bg-stone-50/50 transition"
            >
              <Upload className="w-7 h-7 text-stone-500 mx-auto mb-2" />
              <p className="text-sm font-bold text-stone-900">Bấm chọn hoặc kéo thả tệp vào đây</p>
              <p className="text-xs text-stone-500 mt-1">Chấp nhận: .html, .htm, .zip, .docx, .md</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".html,.htm,.zip,.docx,.md,.markdown,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFilePicked(f);
                  e.target.value = '';
                }}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                value={rawHtmlInput}
                onChange={(e) => setRawHtmlInput(e.target.value)}
                rows={7}
                placeholder="Dán toàn bộ nội dung file HTML (từ <!doctype html> hoặc <body>...) vào đây..."
                className="w-full rounded-xl border border-stone-200 p-3 font-mono text-xs text-stone-900 focus:outline-none focus:border-stone-400"
              />
              <button
                type="button"
                disabled={parsing || uploadingAssets}
                onClick={handleParsePastedHtml}
                className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Phân tích mã HTML
              </button>
            </div>
          )}

          {(parsing || uploadingAssets || mirroringExternal) && (
            <div className="flex items-center gap-2 text-xs font-semibold text-stone-700 bg-stone-50 border border-stone-200 rounded-xl px-3 py-2.5">
              <Loader2 className="w-4 h-4 animate-spin text-red-700" />
              <span>{statusMsg || 'Đang xử lý...'}</span>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {parsedDoc && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                <CheckCircle2 className="w-4 h-4 text-stone-900" />
                Đã đọc xong: {parsedDoc.title}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-stone-600">
                <div>Số từ: <strong className="text-stone-900">{parsedDoc.wordCount}</strong></div>
                <div>Hỏi đáp FAQ: <strong className="text-stone-900">{parsedDoc.faqs.length}</strong></div>
                <div>Chế độ: <strong className="text-stone-900">{parsedDoc.renderMode === 'scoped_html' ? 'Thiết kế riêng' : 'Chuẩn KTN'}</strong></div>
                <div>CSS riêng: <strong className="text-stone-900">{parsedDoc.customCss ? 'Có' : 'Không'}</strong></div>
              </div>

              {parsedDoc.warnings.map((w, idx) => (
                <p key={idx} className="text-xs text-stone-700 bg-white border border-stone-200 rounded-lg px-2.5 py-1.5">
                  {w}
                </p>
              ))}

              {parsedDoc.externalImageUrls.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-stone-200 rounded-lg px-3 py-2">
                  <span className="text-xs text-stone-700">
                    Phát hiện <strong>{parsedDoc.externalImageUrls.length}</strong> ảnh đang trỏ từ trang ngoài. Nên chép về KTN để không bị mất ảnh sau này.
                  </span>
                  <button
                    type="button"
                    disabled={mirroringExternal}
                    onClick={handleMirrorExternalImages}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <DownloadCloud className="w-3.5 h-3.5" />
                    Chép ảnh về máy chủ KTN
                  </button>
                </div>
              )}

              {isEditingExisting && (
                <label className="flex items-center gap-2 text-xs font-semibold text-stone-800 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bodyOnlyPreserveSeo}
                    onChange={(e) => setBodyOnlyPreserveSeo(e.target.checked)}
                    className="rounded border-stone-300"
                  />
                  Chỉ cập nhật nội dung, giữ nguyên URL & cài đặt SEO hiện tại
                </label>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-stone-200 bg-stone-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-100 text-xs font-semibold text-stone-700 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!parsedDoc || parsing || uploadingAssets || mirroringExternal}
            onClick={() => {
              if (!parsedDoc) return;
              onApply({
                doc: parsedDoc,
                layoutWidth,
                bodyOnlyPreserveSeo,
              });
              onClose();
            }}
            className="px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
          >
            Áp dụng vào bài viết
          </button>
        </div>
      </div>
    </div>
  );
};
