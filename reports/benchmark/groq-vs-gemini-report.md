# Báo cáo Benchmark KTN: Groq vs Gemini (R4)

- Thời điểm chạy: `2026-11-20T13:43:17.413Z`
- Chế độ (`mode`): `offline`
- Số kịch bản đánh giá: **150**

## So sánh 5 tiêu chí cốt lõi

| Tiêu chí | groq (`openai/gpt-oss-120b`) | gemini (`gemini-2.5-flash`) |
|---|---:|---:|
| Độ chính xác (Accuracy %) | 76.67% | 76.67% |
| Tốc độ phản hồi — Latency (mean / p50 / p95 ms) | 7.06 / 5.3 / 7.81 ms | 4.79 / 5.13 / 5.87 ms |
| Khả năng hiểu tiếng Việt (Vietnamese Comprehension %) | 100% | 100% |
| Tỷ lệ bịa thông tin (Hallucination Rate %) | 0.67% | 0.67% |
| Chi phí ước tính (Estimated Cost USD / 1.000 lượt / VND) | $0.01837 USD ($0.1225/1k · 468đ) | $0.051001 USD ($0.34/1k · 1301đ) |

## Lưu ý vận hành

- Không chứa secret hay API key trong báo cáo.
- Nguồn dữ liệu: `tests/benchmark/ktn-scenarios-benchmark.json`
- Tổng hợp token đầu vào/đầu ra: groq=78585/10970, gemini=78585/10970.