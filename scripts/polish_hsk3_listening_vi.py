#!/usr/bin/env python3
"""
Merge cleaned Whisper Chinese transcripts, regenerated Pinyin, natural Vietnamese translations,
and accurate explanations into hsk3-l02..18.json (170 listening Qs + 51 example cues),
preserving 100% of measured coordinates, audioSlice timestamps, and official answers.
"""
from __future__ import annotations

import glob
import json
import os
import re
from pypinyin import Style, pinyin

BUNDLES_DIR = r"d:\Vibe\khongtunhi_sofl_style\apps\ktn-web-v2\src\features\learning\data\hsk-lessons"
SCRATCH_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch"

PATCH_FILES = [
    os.path.join(SCRATCH_DIR, "hsk3_vi_l02_07.json"),
    os.path.join(SCRATCH_DIR, "hsk3_vi_l08_13.json"),
    os.path.join(SCRATCH_DIR, "hsk3_vi_l14_18.json"),
]

OFFICIAL_EXAMPLES = {
    "ex1": {
        "textZh": "例如：男：喂，请问张经理在吗？\n女：他正在开会，您半个小时以后再打，好吗？",
        "pinyin": "Lìrú: Nán: Wèi, qǐngwèn Zhāng jīnglǐ zài ma? / Nǚ: Tā zhèngzài kāihuì, nín bàn ge xiǎoshí yǐhòu zài dǎ, hǎo ma?",
        "textVi": "Ví dụ · Nam: A lô, xin hỏi Giám đốc Trương có ở đó không ạ? · Nữ: Anh ấy đang họp, anh gọi lại sau nửa tiếng nữa nhé!",
    },
    "ex2": {
        "textZh": "例如：女：我需要搬一些椅子到楼上办公室，你能来帮忙吗？\n男：没问题，我再叫几个人来帮你。\n问：他们要把椅子搬到哪儿？",
        "pinyin": "Lìrú: Nǚ: Wǒ xūyào bān yìxiē yǐzi dào lóushàng bàngōngshì, nǐ néng lái bāngmáng ma? / Nán: Méi wèntí, wǒ zài jiào jǐ ge rén lái bāng nǐ. / Wèn: Tāmen yào bǎ yǐzi bān dào nǎr?",
        "textVi": "Ví dụ · Nữ: Em cần chuyển mấy cái ghế lên văn phòng tầng trên, anh giúp được không? · Nam: Không vấn đề, để anh gọi thêm mấy người. · Hỏi: Họ định chuyển ghế đi đâu?",
    },
    "ex3": {
        "textZh": "例如：那个年轻人刚来公司不久，很有工作热情，人也很聪明。\n问：关于那个年轻人，可以知道什么？",
        "pinyin": "Lìrú: Nàge niánqīngrén gāng lái gōngsī bù jiǔ, hěn yǒu gōngzuò rèqíng, rén yě hěn cōngming. / Wèn: Guānyú nàge niánqīngrén, kěyǐ zhīdao shénme?",
        "textVi": "Ví dụ · Anh chàng trẻ tuổi kia mới vào công ty chưa lâu, rất nhiệt tình trong công việc và cũng rất thông minh. · Hỏi: Có thể biết gì về chàng trai ấy?",
    },
}


def to_pinyin(zh: str) -> str:
    lines = []
    for line in zh.splitlines():
        line = line.strip()
        if not line:
            continue
        tokens = pinyin(line, style=Style.TONE, heteronym=False)
        lines.append(" ".join(t[0] for t in tokens if t and t[0].strip()))
    return "\n".join(lines)


SHORT_AUDIO_FIXES = {
    "hsk3-l04-q7": {
        "transcriptZh": "这个假期，我想跟朋友一起去草原骑马、看月亮。\n说话人假期要做什么？",
        "transcriptVi": "Kỳ nghỉ này tôi muốn cùng bạn bè đi thảo nguyên cưỡi ngựa, ngắm trăng.\nCâu hỏi: Kỳ nghỉ này người nói định làm gì?",
        "explanationVi": "Đáp án chuẩn là C (看月亮 - ngắm trăng): Người nói dự định cùng bạn đi thảo nguyên cưỡi ngựa và ngắm trăng (去草原骑马、看月亮).",
    },
    "hsk3-l08-q3": {
        "transcriptZh": "医生开的几种药，你知道怎么吃吗？\n我都记住了，谢谢你的关心。",
        "transcriptVi": "Nữ: Mấy loại thuốc bác sĩ kê, anh có biết uống thế nào không?\nNam: Tôi nhớ hết rồi, cảm ơn sự quan tâm của cô.",
        "explanationVi": "Đáp án chuẩn là B: Hội thoại nhắc đến mấy loại thuốc bác sĩ kê và cách uống thuốc (医生开的几种药怎么吃), khớp với bức tranh tương ứng.",
    },
    "hsk3-l09-q1": {
        "transcriptZh": "这次考试的成绩怎么样？\n考得不错，我非常满意。",
        "transcriptVi": "Nữ: Thành tích kỳ thi lần này thế nào?\nNam: Thi khá tốt, tôi rất hài lòng.",
        "explanationVi": "Đáp án chuẩn là C: Hội thoại nói về kết quả bài thi đạt điểm cao đáng hài lòng (成绩不错、非常满意), khớp với bức tranh C.",
    },
    "hsk3-l09-q2": {
        "transcriptZh": "你们班的男生怎么都没在教室？\n他们都在球场踢球呢。",
        "transcriptVi": "Nữ: Sao các bạn nam lớp cậu không ai ở trong lớp thế?\nNam: Mọi người đang đá bóng ngoài sân bóng cả rồi.",
        "explanationVi": "Đáp án chuẩn là A: Các bạn nam đều đang đá bóng ngoài sân (都在球场踢球呢), khớp với bức tranh A.",
    },
    "hsk3-l10-q2": {
        "transcriptZh": "今天中文考试难不难？\n有点难，有几个题我没看懂，不知道写对了没有。",
        "transcriptVi": "Nam: Bài thi tiếng Trung hôm nay có khó không?\nNữ: Hơi khó một chút, có mấy câu mình đọc chưa hiểu, không biết viết đúng chưa nữa.",
        "explanationVi": "Đáp án chuẩn là B: Hội thoại nói về việc làm bài thi tiếng Trung có vài câu khó (中文考试有点难), khớp với bức tranh tương ứng.",
    },
    "hsk3-l10-q3": {
        "transcriptZh": "你为什么在教室门口站着？\n我在等王老师呢，我要把课本还给他。",
        "transcriptVi": "Nam: Sao cậu lại đứng ở cửa lớp học thế?\nNữ: Mình đang đợi thầy Vương, mình cần trả lại sách giáo khoa cho thầy.",
        "explanationVi": "Đáp án chuẩn là C: Người nói đứng đợi ở cửa lớp để trả lại sách giáo khoa cho thầy Vương (等王老师把课本还给他).",
    },
    "hsk3-l12-q2": {
        "transcriptZh": "你最喜欢哪个季节？\n春天天气不冷也不热，花也都开了。",
        "transcriptVi": "Nam: Cậu thích nhất mùa nào?\nNữ: Mùa xuân thời tiết không lạnh cũng không nóng, hoa cũng nở rộ cả rồi.",
        "explanationVi": "Đáp án chuẩn là B: Hội thoại khen mùa xuân thời tiết dễ chịu và hoa nở rộ (春天天气不冷也不热，花也都开了), khớp với tranh mùa xuân.",
    },
    "hsk3-l13-q2": {
        "transcriptZh": "你看，我给你带回来了什么礼物？\n都老夫老妻了，你还送我礼物啊？谢谢！",
        "transcriptVi": "Nam: Bà nhìn xem, tôi mang quà gì về cho bà này?\nNữ: Vợ chồng già với nhau rồi mà ông vẫn tặng quà cho tôi à? Cảm ơn ông nhé!",
        "explanationVi": "Đáp án chuẩn là B: Hai vợ chồng lớn tuổi tặng quà cho nhau (老夫老妻送礼物), khớp với bức tranh tương ứng.",
    },
    "hsk3-l16-q2": {
        "transcriptZh": "你想养一只小狗吗？\n非常想，但是妈妈说小狗比小猫难照顾，每天都要带它们出门。",
        "transcriptVi": "Nam: Cậu có muốn nuôi một chú cún con không?\nNữ: Muốn lắm chứ, nhưng mẹ bảo chó con khó chăm hơn mèo con, ngày nào cũng phải dắt đi dạo.",
        "explanationVi": "Đáp án chuẩn là C: Hội thoại nhắc tới việc muốn nuôi chó con và phải dắt đi dạo mỗi ngày (养小狗，每天带出门), khớp với tranh C.",
    },
    "hsk3-l17-q2": {
        "transcriptZh": "您已经住到新家里了吗？\n我还没搬呢，屋子里还没打扫好。",
        "transcriptVi": "Nam: Cô đã dọn vào nhà mới ở chưa?\nNữ: Tôi vẫn chưa chuyển vào đâu, trong phòng vẫn chưa dọn dẹp xong.",
        "explanationVi": "Đáp án chuẩn là B: Người nói cho biết chưa chuyển sang nhà mới vì trong phòng chưa dọn dẹp xong (还没搬，屋子还没打扫好).",
    },
}


def main() -> int:
    merged: dict[str, dict] = {}
    for pf in PATCH_FILES:
        if not os.path.exists(pf):
            raise FileNotFoundError(f"Missing patch file: {pf}")
        data = json.load(open(pf, encoding="utf-8"))
        for k, v in data.items():
            merged[k] = v
    merged.update(SHORT_AUDIO_FIXES)

    if len(merged) != 170:
        raise RuntimeError(f"Expected 170 entries across 3 patch files, got {len(merged)}")

    updated_qs = 0
    updated_cues = 0
    updated_exs = 0

    for lnum in range(2, 19):
        fpath = os.path.join(BUNDLES_DIR, f"hsk3-l{lnum:02d}.json")
        bundle = json.load(open(fpath, encoding="utf-8"))

        q_updates: dict[str, dict] = {}
        for sec in bundle["worksheet"]["sections"]:
            for q in sec["questions"]:
                qid = q["id"]
                if qid in merged:
                    patch = merged[qid]
                    clean_zh = patch["transcriptZh"].strip()
                    clean_vi = patch["transcriptVi"].strip()
                    clean_exp = patch["explanationVi"].strip()
                    clean_py = to_pinyin(clean_zh)
                    if not re.search(r"[\u4e00-\u9fff]", clean_zh):
                        raise RuntimeError(f"{qid}: clean_zh lacks Hanzi: {clean_zh!r}")
                    if clean_zh.lower() == clean_py.lower():
                        raise RuntimeError(f"{qid}: pinyin equals zh")
                    q["transcriptZh"] = clean_zh
                    q["transcriptPinyin"] = clean_py
                    q["transcriptVi"] = clean_vi
                    q["explanationVi"] = clean_exp
                    q_updates[qid] = {
                        "textZh": clean_zh.replace("\n", " "),
                        "pinyin": clean_py.replace("\n", " "),
                        "textVi": clean_vi.replace("\n", " · "),
                    }
                    updated_qs += 1

        for pg in bundle["overlay"]["pages"]:
            for cue in pg.get("lineCues", []):
                cid = cue.get("id", "")
                m = re.match(r"^(hsk3-l\d{2}-q\d+)-line$", cid)
                if m and m.group(1) in q_updates:
                    u = q_updates[m.group(1)]
                    cue["textZh"] = u["textZh"]
                    cue["pinyin"] = u["pinyin"]
                    cue["textVi"] = u["textVi"]
                    updated_cues += 1
                elif cid.endswith("-ex1"):
                    cue.update(OFFICIAL_EXAMPLES["ex1"])
                    updated_exs += 1
                elif cid.endswith("-ex2"):
                    cue.update(OFFICIAL_EXAMPLES["ex2"])
                    updated_exs += 1
                elif cid.endswith("-ex3"):
                    cue.update(OFFICIAL_EXAMPLES["ex3"])
                    updated_exs += 1

        with open(fpath, "w", encoding="utf-8") as f:
            json.dump(bundle, f, ensure_ascii=False, indent=2)

    print(
        f"[POLISH HSK3] Updated {updated_qs} questions, {updated_cues} question lineCues, "
        f"{updated_exs} example cues across hsk3-l02..18.json"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
