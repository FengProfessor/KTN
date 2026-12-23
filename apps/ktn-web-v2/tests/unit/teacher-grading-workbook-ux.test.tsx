import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TeacherGradingPopup } from '@/features/teacher/components/TeacherGradingPopup';
import { useUiStore } from '@/stores/useUiStore';
import type { KtnHomework } from '@/types/ktn.types';

const BASE_HW: KtnHomework = {
  id: 'HW-WB-001',
  student_email: 'be.an@khongtunhi.com',
  student_name: 'Bé Minh An',
  class_code: 'HSK1-01',
  course_id: 'CLASS_HSK1-01',
  lesson_num: 301,
  lesson_title: 'Buổi 3 · Bài tập Pinyin',
  file_url: '',
  file_type: '',
  attachments: [],
  student_note: 'Con đã hoàn thành đầy đủ ạ',
  status: 'pending',
  score: null,
  teacher_feedback: null,
  teacher_audio_url: null,
  submitted_at: '2026-12-22T09:00:00Z',
};

describe('TeacherGradingPopup — Kết quả bài tập (workbookAnswers) & Thu âm 1 chạm', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useUiStore.setState({ lang: 'vi', isDemoMode: false, toasts: [] });
  });

  it('renders "Kết quả bài tập" card when workbook_answers contains structured exercise answers and exposes 1-tap voice button', () => {
    const hwWithWorkbook: KtnHomework = {
      ...BASE_HW,
      workbook_answers: {
        bookTab: 'sbt',
        q1: 'nǐ hǎo',
        q2: 'xièxie',
        autoScore: 9,
        totalQuestions: 10,
      },
    };

    render(<TeacherGradingPopup open onClose={vi.fn()} homework={hwWithWorkbook} />);

    const wbCard = screen.getByTestId('grading-workbook-answers-card');
    expect(wbCard).toBeInTheDocument();
    expect(wbCard).toHaveTextContent(/Kết quả bài tập/i);
    expect(wbCard).toHaveTextContent('nǐ hǎo');
    expect(screen.getByTestId('grading-voice-record-btn')).toBeInTheDocument();
  });

  it('hides workbook answers card cleanly for legacy submissions with only textAnswer or image attachment', () => {
    const legacyHw: KtnHomework = {
      ...BASE_HW,
      id: 'HW-LEGACY-002',
      file_url: 'https://cdn.example.com/hw/page1.png',
      file_type: 'image/png',
      attachments: [
        {
          title: 'Ảnh vở viết',
          fileUrl: 'https://cdn.example.com/hw/page1.png',
          mediaType: 'image/png',
        },
      ],
      workbook_answers: {
        textAnswer: 'Con gửi ảnh bài viết tay buổi 3 ạ.',
      },
    };

    render(<TeacherGradingPopup open onClose={vi.fn()} homework={legacyHw} />);

    expect(screen.queryByTestId('grading-workbook-answers-card')).not.toBeInTheDocument();
    expect(screen.getByText('Con gửi ảnh bài viết tay buổi 3 ạ.')).toBeInTheDocument();
    expect(screen.getByTestId('grading-popup-attachment-item')).toBeInTheDocument();
  });

  it('closes safely without confirm dialog when clean, and prompts confirm on Escape when dirty', () => {
    const onClose = vi.fn();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    render(<TeacherGradingPopup open onClose={onClose} homework={BASE_HW} />);

    fireEvent.click(screen.getByTestId('close-grading-popup-btn'));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByTestId('teacher-feedback-input'), {
      target: { value: 'Phát âm rất tốt!' },
    });
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
