import json
import os
import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"d:\Vibe\khongtunhi_sofl_style"
BUNDLES_DIR = os.path.join(
    ROOT, "apps", "ktn-web-v2", "src", "features", "learning", "data", "hsk-lessons"
)
PDF_PATH = os.path.join(ROOT, "assets", "hsk2", "docs", "HSK2_SBT.pdf")
AUDIT_DIR = r"C:\Users\tapho\.gemini\antigravity\brain\cf21578a-5533-4bee-a7b1-82f567f210f2\scratch\hsk2_zici_audit"

ZICI_BANK_AND_QS = {
    1: {
        "bank": [
            {"key": "茶杯", "pinyin": "chábēi", "vi": "cốc trà"},
            {"key": "雨衣", "pinyin": "yǔyī", "vi": "áo mưa"},
            {"key": "好喝", "pinyin": "hǎohē", "vi": "ngon (đồ uống)"},
        ],
        "qs": [
            ("他喜欢喝茶，我就给他买了个（", "）。", "Tā xǐhuan hē chá, wǒ jiù gěi tā mǎile gè (...).", "Anh ấy thích uống trà nên tôi mua tặng anh ấy một chiếc (...).", "茶杯", "Cần danh từ chỉ đồ vật dùng để uống trà.", "茶杯 (chábēi) nghĩa là cái cốc uống trà, hợp với ngữ cảnh thích uống trà → chọn 茶杯."),
            ("下雨了，她穿了一件（", "）。", "Xià yǔ le, tā chuānle yí jiàn (...).", "Trời mưa rồi, cô ấy mặc một chiếc (...).", "雨衣", "Trời mưa cần đồ mặc che mưa, đi với lượng từ 件.", "雨衣 (yǔyī) nghĩa là áo mưa, ghép từ 雨 (mưa) + 衣 (áo) → chọn 雨衣."),
            ("牛奶很（", "），你是在哪儿买的？", "Niúnǎi hěn (...), nǐ shì zài nǎr mǎi de?", "Sữa bò rất (...), bạn mua ở đâu thế?", "好喝", "Sau phó từ 很 cần tính từ miêu tả vị đồ uống.", "好喝 (hǎohē) nghĩa là uống ngon, dùng cho đồ uống như 牛奶 (sữa) → chọn 好喝."),
        ],
    },
    2: {
        "bank": [
            {"key": "下次", "pinyin": "xià cì", "vi": "lần sau"},
            {"key": "公交站", "pinyin": "gōngjiāozhàn", "vi": "trạm xe buýt"},
            {"key": "火车站", "pinyin": "huǒchēzhàn", "vi": "ga tàu hỏa"},
        ],
        "qs": [
            ("我们还是（", "）再去饭店吃饭吧。", "Wǒmen háishi (...) zài qù fàndiàn chī fàn ba.", "Chúng ta hay là (...) hẵng đi nhà hàng ăn cơm nhé.", "下次", "Cụm từ chỉ thời gian tương lai trước động từ 再去.", "下次 (xià cì) nghĩa là lần tới / lần sau, hợp với 再去 → chọn 下次."),
            ("前边有个（", "），我们去看一下有没有到学校的车。", "Qiánbian yǒu gè (...), wǒmen qù kàn yíxià yǒu méiyǒu dào xuéxiào de chē.", "Phía trước có một (...), chúng ta qua xem có xe đến trường không.", "公交站", "Nơi đón xe buýt đi học (到学校的车).", "公交站 (gōngjiāozhàn) là trạm xe buýt công cộng → chọn 公交站."),
            ("我们的火车是十点的，现在九点多了，打车去（", "）吧。", "Wǒmen de huǒchē shì shí diǎn de, xiànzài jiǔ diǎn duō le, dǎchē qù (...) ba.", "Chuyến tàu của chúng ta lúc 10 giờ, giờ hơn 9 giờ rồi, bắt taxi tới (...) đi.", "火车站", "Đi tàu hỏa (火车) thì cần ra nhà ga nào?", "火车站 (huǒchēzhàn) là nhà ga tàu hỏa → chọn 火车站."),
        ],
    },
    3: {
        "bank": [
            {"key": "洗车", "pinyin": "xǐchē", "vi": "rửa xe"},
            {"key": "书桌", "pinyin": "shūzhuō", "vi": "bàn học / bàn làm việc"},
            {"key": "回国", "pinyin": "huí guó", "vi": "về nước"},
        ],
        "qs": [
            ("明天有雨，你别去（", "）了。", "Míngtiān yǒu yǔ, nǐ bié qù (...) le.", "Ngày mai có mưa đấy, bạn đừng đi (...) nữa.", "洗车", "Ngày mai trời mưa thì không nên đi làm việc gì liên quan đến xe?", "洗车 (xǐchē) nghĩa là rửa xe; trời sắp mưa nên khuyên đừng đi rửa xe → chọn 洗车."),
            ("我的（", "）是在网上买的。", "Wǒ de (...) shì zài wǎngshang mǎi de.", "(...) của tôi là mua trên mạng đấy.", "书桌", "Sau 我的 cần một danh từ chỉ đồ vật mua trên mạng.", "书桌 (shūzhuō) là cái bàn học/bàn viết sách → chọn 书桌."),
            ("安妮有点儿事，她明天要（", "）。", "Ānnī yǒu diǎnr shì, tā míngtiān yào (...).", "Anne có chút việc, ngày mai cô ấy phải (...).", "回国", "Sau trợ động từ 要 cần một cụm động từ chỉ việc đi lại.", "回国 (huí guó) nghĩa là trở về nước → chọn 回国."),
        ],
    },
    4: {
        "bank": [
            {"key": "饭菜", "pinyin": "fàncài", "vi": "cơm nước, món ăn"},
            {"key": "白猫", "pinyin": "bái māo", "vi": "mèo trắng"},
            {"key": "休息室", "pinyin": "xiūxishì", "vi": "phòng nghỉ"},
        ],
        "qs": [
            ("我很喜欢吃你做的（", "）。", "Wǒ hěn xǐhuan chī nǐ zuò de (...).", "Tôi rất thích ăn (...) do bạn nấu.", "饭菜", "Sau động từ 吃 và cụm 你做的 cần danh từ chỉ món ăn.", "饭菜 (fàncài) nghĩa là cơm nước / đồ ăn thức uống → chọn 饭菜."),
            ("小明家有一只黑猫，我家的那只是（", "）。", "Xiǎomíng jiā yǒu yì zhī hēi māo, wǒ jiā de nà zhī shì (...).", "Nhà Tiểu Minh có một con mèo đen, con nhà tôi là (...).", "白猫", "Đối lập với 黑猫 (mèo đen) ở vế trước.", "白猫 (bái māo) là mèo trắng → chọn 白猫."),
            ("这是一间（", "），工作累了可以来休息休息。", "Zhè shì yì jiān (...), gōngzuò lèile kěyǐ lái xiūxi xiūxi.", "Đây là một căn (...), làm việc mệt có thể vào nghỉ ngơi.", "休息室", "Đi với lượng từ 间 (căn phòng) và dùng để nghỉ ngơi (休息).", "休息室 (xiūxishì) là phòng nghỉ ngơi → chọn 休息室."),
        ],
    },
    5: {
        "bank": [
            {"key": "请进", "pinyin": "qǐng jìn", "vi": "mời vào"},
            {"key": "奶茶店", "pinyin": "nǎichádiàn", "vi": "tiệm trà sữa"},
            {"key": "等车", "pinyin": "děng chē", "vi": "đợi xe"},
        ],
        "qs": [
            ("这就是我的家，（", "）。", "Zhè jiù shì wǒ de jiā, (...).", "Đây chính là nhà tôi, (...).", "请进", "Khi đón khách tới nhà, câu nói lịch sự là gì?", "请进 (qǐng jìn) nghĩa là mời vào nhà → chọn 请进."),
            ("前边有一家（", "），你去过吗？", "Qiánbian yǒu yì jiā (...), nǐ qùguo ma?", "Phía trước có một (...), bạn đã từng đến chưa?", "奶茶店", "Sau lượng từ 一家 cần một danh từ chỉ cửa hàng/quán.", "奶茶店 (nǎichádiàn) là quán trà sữa → chọn 奶茶店."),
            ("你到了吗？我（", "）呢，公交车还没来。", "Nǐ dàole ma? Wǒ (...) ne, gōngjiāochē hái méi lái.", "Bạn tới chưa? Tôi đang (...) đây, xe buýt vẫn chưa tới.", "等车", "Xe buýt chưa tới (公交车还没来) nên đang làm gì?", "等车 (děng chē) nghĩa là đang đợi xe → chọn 等车."),
        ],
    },
    6: {
        "bank": [
            {"key": "鸡肉", "pinyin": "jīròu", "vi": "thịt gà"},
            {"key": "红笔", "pinyin": "hóng bǐ", "vi": "bút đỏ"},
            {"key": "开机", "pinyin": "kāijī", "vi": "bật máy"},
        ],
        "qs": [
            ("我很喜欢吃（", "），你呢？", "Wǒ hěn xǐhuan chī (...), nǐ ne?", "Tôi rất thích ăn (...), còn bạn?", "鸡肉", "Sau động từ 吃 cần danh từ chỉ món ăn.", "鸡肉 (jīròu) là thịt gà → chọn 鸡肉."),
            ("你有（", "）吗？我想写几个字。", "Nǐ yǒu (...) ma? Wǒ xiǎng xiě jǐ gè zì.", "Bạn có (...) không? Tôi muốn viết mấy chữ.", "红笔", "Muốn viết chữ (写几个字) thì cần dụng cụ viết nào?", "红笔 (hóng bǐ) là cây bút màu đỏ → chọn 红笔."),
            ("我的手机不能（", "）了，你能帮忙看看吗？", "Wǒ de shǒujī bù néng (...) le, nǐ néng bāngmáng kànkan ma?", "Điện thoại của tôi không thể (...) nữa rồi, bạn xem giúp được không?", "开机", "Trục trặc thường gặp với điện thoại (手机) khi mở nguồn.", "开机 (kāijī) nghĩa là mở nguồn / khởi động máy → chọn 开机."),
        ],
    },
    7: {
        "bank": [
            {"key": "鱼肉", "pinyin": "yúròu", "vi": "thịt cá"},
            {"key": "画师", "pinyin": "huàshī", "vi": "họa sĩ"},
            {"key": "运动服", "pinyin": "yùndòngfú", "vi": "quần áo thể thao"},
        ],
        "qs": [
            ("今天吃（", "）饺子，好不好？", "Jīntiān chī (...) jiǎozi, hǎo bu hǎo?", "Hôm nay ăn sủi cảo nhân (...), được không?", "鱼肉", "Đứng trước 饺子 để chỉ nhân bánh sủi cảo.", "鱼肉 (yúròu) là thịt cá, 鱼肉饺子 là sủi cảo nhân cá → chọn 鱼肉."),
            ("我认识那个（", "）。", "Wǒ rènshi nàge (...).", "Tôi quen biết vị (...) kia.", "画师", "Sau động từ 认识 và đại từ 那个 cần danh từ chỉ người.", "画师 (huàshī) là họa sĩ → chọn 画师."),
            ("这是姐姐新买的（", "）。", "Zhè shì jiějie xīn mǎi de (...).", "Đây là bộ (...) chị gái mới mua.", "运动服", "Đồ vật dùng được với động từ 买 (mua).", "运动服 (yùndòngfú) là trang phục thể thao → chọn 运动服."),
        ],
    },
    8: {
        "bank": [
            {"key": "茶馆", "pinyin": "cháguǎn", "vi": "quán trà"},
            {"key": "桌椅", "pinyin": "zhuōyǐ", "vi": "bàn ghế"},
            {"key": "夫妻", "pinyin": "fūqī", "vi": "vợ chồng"},
        ],
        "qs": [
            ("今天下午我们去（", "）喝茶吧。", "Jīntiān xiàwǔ wǒmen qù (...) hē chá ba.", "Chiều nay chúng mình ra (...) uống trà nhé.", "茶馆", "Địa điểm để đi uống trà (喝茶).", "茶馆 (cháguǎn) là quán trà → chọn 茶馆."),
            ("教室里的（", "）都很新，也很舒服。", "Jiàoshì lǐ de (...) dōu hěn xīn, yě hěn shūfu.", "(...) trong phòng học đều rất mới, cũng rất thoải mái.", "桌椅", "Đồ dùng trong phòng học gồm bàn và ghế.", "桌椅 (zhuōyǐ) ghép từ 桌子 + 椅子 (bàn ghế) → chọn 桌椅."),
            ("他们（", "）两个每星期都会来这家饭馆吃饭。", "Tāmen (...) liǎng gè měi xīngqī dōu huì lái zhè jiā fànguǎn chī fàn.", "Hai (...) họ tuần nào cũng đến nhà hàng này ăn cơm.", "夫妻", "Đi sau 他们 và trước 两个 để chỉ hai người.", "夫妻 (fūqī) nghĩa là vợ chồng → chọn 夫妻."),
        ],
    },
    9: {
        "bank": [
            {"key": "咖啡杯", "pinyin": "kāfēibēi", "vi": "cốc cà phê"},
            {"key": "男生", "pinyin": "nánshēng", "vi": "nam sinh"},
            {"key": "咖啡店", "pinyin": "kāfēidiàn", "vi": "quán cà phê"},
        ],
        "qs": [
            ("您好，这个（", "）多少钱？", "Nín hǎo, zhège (...) duōshao qián?", "Xin hỏi, chiếc (...) này bao nhiêu tiền?", "咖啡杯", "Đi với 这个 để hỏi giá một đồ vật.", "咖啡杯 (kāfēibēi) là cốc cà phê → chọn 咖啡杯."),
            ("我认识那个（", "），我们是同学。", "Wǒ rènshi nàge (...), wǒmen shì tóngxué.", "Tôi quen bạn (...) kia, chúng tôi là bạn cùng lớp.", "男生", "Vế sau nói là bạn học (同学), nên chỗ trống chỉ người.", "男生 (nánshēng) nghĩa là bạn học nam / nam sinh → chọn 男生."),
            ("我有点儿累了，我们去（", "）里休息一下吧。", "Wǒ yǒudiǎnr lèi le, wǒmen qù (...) lǐ xiūxi yíxià ba.", "Tôi hơi mệt rồi, mình vào (...) nghỉ một chút đi.", "咖啡店", "Đi trước phương vị từ 里 để chỉ nơi vào nghỉ ngơi.", "咖啡店 (kāfēidiàn) là quán cà phê → chọn 咖啡店."),
        ],
    },
    10: {
        "bank": [
            {"key": "汉字本", "pinyin": "Hànzìběn", "vi": "vở viết chữ Hán"},
            {"key": "说错", "pinyin": "shuōcuò", "vi": "nói nhầm"},
            {"key": "门后", "pinyin": "mén hòu", "vi": "sau cửa"},
        ],
        "qs": [
            ("你看见我的（", "）了吗？", "Nǐ kànjiàn wǒ de (...) le ma?", "Bạn có nhìn thấy cuốn (...) của tôi không?", "汉字本", "Sau 我的 cần danh từ chỉ đồ vật.", "汉字本 (Hànzìběn) là quyển vở tập viết chữ Hán → chọn 汉字本."),
            ("考试一点开始，不是七点，她（", "）了。", "Kǎoshì yì diǎn kāishǐ, bú shì qī diǎn, tā (...) le.", "Kỳ thi 1 giờ mới bắt đầu, không phải 7 giờ, cô ấy (...) rồi.", "说错", "Thông tin đúng là 1 giờ chứ không phải 7 giờ nên cô ấy nói sai.", "说错 (shuōcuò) nghĩa là nói nhầm, nói sai → chọn 说错."),
            ("篮球在（", "），你别忘了拿。", "Lánqiú zài (...), nǐ bié wàngle ná.", "Quả bóng rổ ở (...), bạn đừng quên cầm theo.", "门后", "Sau giới từ 在 cần cụm từ chỉ vị trí.", "门后 (mén hòu) là phía sau cánh cửa → chọn 门后."),
        ],
    },
    11: {
        "bank": [
            {"key": "泳裤", "pinyin": "yǒngkù", "vi": "quần bơi"},
            {"key": "身旁", "pinyin": "shēn páng", "vi": "bên cạnh"},
            {"key": "水果店", "pinyin": "shuǐguǒdiàn", "vi": "tiệm hoa quả"},
        ],
        "qs": [
            ("妈妈给小明买了一条黑色的（", "），他很喜欢。", "Māma gěi Xiǎomíng mǎile yì tiáo hēisè de (...), tā hěn xǐhuan.", "Mẹ mua cho Tiểu Minh một chiếc (...) màu đen, cậu ấy rất thích.", "泳裤", "Đi với lượng từ 条 (chiếc quần) và màu đen.", "泳裤 (yǒngkù) là quần bơi → chọn 泳裤."),
            ("我（", "）的那个男孩儿就是你男朋友吧？", "Wǒ (...) de nàge nánháir jiù shì nǐ nánpéngyou ba?", "Cậu con trai đứng (...) tôi chính là bạn trai của bạn phải không?", "身旁", "Chỉ vị trí ngay bên cạnh người nói.", "身旁 (shēn páng) nghĩa là bên cạnh / bên mình → chọn 身旁."),
            ("我们问问前边那个人吧，看看去（", "）要往哪边走。", "Wǒmen wènwen qiánbian nàge rén ba, kànkan qù (...) yào wǎng nǎ biān zǒu.", "Chúng ta hỏi người phía trước xem đi tới (...) phải rẽ hướng nào.", "水果店", "Sau động từ 去 cần danh từ chỉ địa điểm.", "水果店 (shuǐguǒdiàn) là cửa hàng hoa quả → chọn 水果店."),
        ],
    },
    12: {
        "bank": [
            {"key": "晴天", "pinyin": "qíng tiān", "vi": "ngày nắng"},
            {"key": "阴天", "pinyin": "yīn tiān", "vi": "trời âm u"},
            {"key": "地铁站", "pinyin": "dìtiězhàn", "vi": "ga tàu điện ngầm"},
        ],
        "qs": [
            ("今天是个（", "），我们出去玩吧。", "Jīntiān shì gè (...), wǒmen chūqù wán ba.", "Hôm nay là một (...), chúng mình ra ngoài chơi đi.", "晴天", "Thời tiết đẹp để rủ nhau đi chơi (出去玩).", "晴天 (qíng tiān) là ngày nắng đẹp → chọn 晴天."),
            ("现在（", "）了，要下雨了，我们回家吧。", "Xiànzài (...) le, yào xià yǔ le, wǒmen huí jiā ba.", "Bây giờ trời (...) rồi, sắp mưa rồi, mình về nhà thôi.", "阴天", "Dấu hiệu trời sắp mưa (要下雨了).", "阴天 (yīn tiān) là trời nhiều mây / âm u → chọn 阴天."),
            ("我已经从（", "）出来了，没看到你，你到哪儿了？", "Wǒ yǐjīng cóng (...) chūlai le, méi kàndào nǐ, nǐ dào nǎr le?", "Tôi đã từ (...) đi ra rồi mà không thấy bạn, bạn tới đâu rồi?", "地铁站", "Nơi đi từ trong đó bước ra ngoài (从...出来).", "地铁站 (dìtiězhàn) là trạm tàu điện ngầm → chọn 地铁站."),
        ],
    },
    13: {
        "bank": [
            {"key": "红花", "pinyin": "hóng huā", "vi": "hoa đỏ"},
            {"key": "网名", "pinyin": "wǎngmíng", "vi": "tên tài khoản mạng"},
            {"key": "大楼", "pinyin": "dàlóu", "vi": "tòa nhà lớn"},
        ],
        "qs": [
            ("这些（", "）真漂亮，你想不想买一些？", "Zhèxiē (...) zhēn piàoliang, nǐ xiǎng bu xiǎng mǎi yìxiē?", "Những bông (...) này đẹp thật, bạn có muốn mua một ít không?", "红花", "Vật đẹp (漂亮) và mua được theo cụm 这些.", "红花 (hóng huā) nghĩa là hoa màu đỏ → chọn 红花."),
            ("你的（", "）叫什么？是“小月”吗？", "Nǐ de (...) jiào shénme? Shì “Xiǎoyuè” ma?", "(...) của bạn tên gì? Có phải là “Tiểu Nguyệt” không?", "网名", "Tên gọi đi với động từ 叫 và biệt danh “小月”.", "网名 (wǎngmíng) là nickname / tên dùng trên mạng → chọn 网名."),
            ("旁边那个（", "）里可能有洗手间，你去那里找找吧。", "Pángbiān nàge (...) lǐ kěnéng yǒu xǐshǒujiān, nǐ qù nàli zhǎozhao ba.", "Trong (...) bên cạnh chắc có nhà vệ sinh đấy, bạn qua đó tìm thử xem.", "大楼", "Công trình bên trong có nhà vệ sinh (洗手间).", "大楼 (dàlóu) là tòa nhà cao tầng / tòa nhà lớn → chọn 大楼."),
        ],
    },
    14: {
        "bank": [
            {"key": "女生", "pinyin": "nǚshēng", "vi": "nữ sinh"},
            {"key": "钱包", "pinyin": "qiánbāo", "vi": "ví tiền"},
            {"key": "楼前", "pinyin": "lóu qián", "vi": "trước tòa nhà"},
        ],
        "qs": [
            ("你们班有多少个（", "）？", "Nǐmen bān yǒu duōshao gè (...)?", "Lớp các bạn có bao nhiêu bạn (...)?", "女生", "Đếm số bạn học trong lớp (班).", "女生 (nǚshēng) nghĩa là học sinh nữ / nữ sinh → chọn 女生."),
            ("你看见我的（", "）了吗？", "Nǐ kànjiàn wǒ de (...) le ma?", "Bạn có nhìn thấy chiếc (...) của tôi không?", "钱包", "Đồ vật cá nhân đi với 我的.", "钱包 (qiánbāo) là cái ví tiền → chọn 钱包."),
            ("你看，（", "）站着一个人，手里还拿着花。是来找你的吗？", "Nǐ kàn, (...) zhànzhe yí gè rén, shǒu lǐ hái názhe huā. Shì lái zhǎo nǐ de ma?", "Nhìn kìa, (...) có một người đang đứng, tay còn cầm hoa. Có phải tới tìm bạn không?", "楼前", "Vị trí có người đang đứng đợi (站着一个人).", "楼前 (lóu qián) nghĩa là phía trước tòa nhà → chọn 楼前."),
        ],
    },
    15: {
        "bank": [
            {"key": "书名", "pinyin": "shūmíng", "vi": "tên sách"},
            {"key": "高中生", "pinyin": "gāozhōngshēng", "vi": "học sinh cấp 3"},
            {"key": "车票", "pinyin": "chēpiào", "vi": "vé xe"},
        ],
        "qs": [
            ("你记得那本书的（", "）吗？", "Nǐ jìde nà běn shū de (...) ma?", "Bạn có nhớ (...) của cuốn sách kia không?", "书名", "Danh từ đi với 那本书的 (của quyển sách đó).", "书名 (shūmíng) là tựa đề / tên sách → chọn 书名."),
            ("我哥比我大两岁，是一个（", "）。", "Wǒ gē bǐ wǒ dà liǎng suì, shì yí gè (...).", "Anh trai lớn hơn tôi 2 tuổi, là một (...).", "高中生", "Chỉ thân phận học sinh sau 一个.", "高中生 (gāozhōngshēng) là học sinh trung học phổ thông → chọn 高中生."),
            ("我买好（", "）了，我们坐车去吧。", "Wǒ mǎihǎo (...) le, wǒmen zuò chē qù ba.", "Tôi mua xong (...) rồi, chúng mình ngồi xe đi thôi.", "车票", "Mua xong thứ gì trước khi lên xe (坐车)?", "车票 (chēpiào) là vé xe → chọn 车票."),
        ],
    },
}


def find_zici_boxes(doc: fitz.Document, pdf_page: int):
    pix = doc[pdf_page - 1].get_pixmap(matrix=fitz.Matrix(2, 2), colorspace=fitz.csRGB)
    rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
    H, W, _ = rgb.shape
    roi = rgb[int(H * 0.70) : int(H * 0.82), int(W * 0.04) : int(W * 0.16)]
    orange = (roi[:, :, 0].astype(int) - roi[:, :, 2].astype(int)) > 55
    ys = np.where(orange.sum(axis=1) > 5)[0]
    m5_y = int(H * 0.70) + int(ys.max()) if len(ys) else int(H * 0.74)

    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    ink = gray < 200
    rs = ink[m5_y + 4 : int(H * 0.92), int(W * 0.08) : int(W * 0.92)].sum(axis=1)
    qbands = []
    in_b = False
    bs = 0
    for i, s in enumerate(rs):
        if s > 5 and not in_b:
            in_b = True
            bs = i
        elif s <= 5 and in_b:
            in_b = False
            if i - bs >= 20:  # Hanzi row is ~24-28px at 2x, Pinyin row is ~14-17px
                y0, y1 = m5_y + 4 + bs, m5_y + 4 + i
                # Verify it actually starts on the left with (1)/(2)/(3) and has interior blank gap >= 2.8% W
                band = ink[y0:y1, :]
                col_ink = band.sum(axis=0) > 0
                xs_ink = np.where(col_ink)[0]
                if len(xs_ink) > 0 and xs_ink[0] < int(W * 0.16):
                    left_lim = max(int(W * 0.14), int(xs_ink[0]))
                    right_lim = min(int(W * 0.90), int(xs_ink[-1]))
                    gaps = []
                    in_g = False
                    gs = 0
                    for x in range(left_lim, right_lim + 1):
                        if not col_ink[x] and not in_g:
                            in_g = True
                            gs = x
                        elif col_ink[x] and in_g:
                            in_g = False
                            if x - gs >= int(W * 0.028):
                                gaps.append((x - gs, gs, x))
                    if gaps:
                        qbands.append((y0, y1, max(gaps)))

    assert len(qbands) == 3, f"Expected 3 blank rows on p.{pdf_page}, got {len(qbands)}: {qbands}"
    boxes = []
    for y0, y1, (_, gx0, gx1) in qbands:
        bx = round((gx0 + 1) * 100.0 / W, 2)
        bw = round((gx1 - gx0 - 2) * 100.0 / W, 2)
        by = round((y0 - 3) * 100.0 / H, 2)
        bh = round((y1 - y0 + 6) * 100.0 / H, 2)
        cy = round((by + bh / 2.0), 2)
        info_x = 94.0
        for cand_x in [93.5, 92.0, 95.0, 90.0]:
            rx0, rx1 = int((cand_x - 2.3) * W / 100), int((cand_x + 2.3) * W / 100)
            ry0, ry1 = int((cy - 1.4) * H / 100), int((cy + 1.4) * H / 100)
            if float(np.mean(ink[max(0, ry0):min(H, ry1), max(0, rx0):min(W, rx1)])) * 100.0 < 1.0:
                info_x = cand_x
                break
        boxes.append({"boxRect": {"x": bx, "y": by, "w": bw, "h": bh}, "infoPos": {"x": info_x, "y": cy}})
    roi2 = rgb[int(H * 0.34) : int(H * 0.46), int(W * 0.04) : int(W * 0.16)]
    orange2 = (roi2[:, :, 0].astype(int) - roi2[:, :, 2].astype(int)) > 55
    ys2 = np.where(orange2.sum(axis=1) > 5)[0]
    m2_top_pct = (int(H * 0.34) + int(ys2.min())) * 100.0 / H if len(ys2) else 41.0
    crop_top = round(max(36.0, m2_top_pct - 2.0), 1)
    return boxes, rgb, {"top": crop_top, "bottom": 93.0}


def main():
    os.makedirs(AUDIT_DIR, exist_ok=True)
    doc = fitz.open(PDF_PATH)
    zici_pages_checked = 0
    hanzi_filled = 0

    for l in range(1, 16):
        bpath = os.path.join(BUNDLES_DIR, f"hsk2-l{l:02d}.json")
        with open(bpath, "r", encoding="utf-8") as f:
            data = json.load(f)

        z_pdf = 10 * l + 2
        z_printed = 10 * l - 8
        z_info = ZICI_BANK_AND_QS[l]
        boxes, rgb, z_crop_y = find_zici_boxes(doc, z_pdf)

        # Build zici section & questions
        bank = z_info["bank"]
        pick_choices = [b["key"] for b in bank]
        opts = [{"key": b["key"], "vietsub": f"{b['pinyin']} — {b['vi']}"} for b in bank]
        z_qs = []
        z_q_ovs = []
        for idx, (pre, post, py, vi, ans, hint, expl) in enumerate(z_info["qs"]):
            qid = f"hsk2-l{l}-zici-{idx+1}"
            p_zh = f"{pre} ___ {post}".replace("（ ___ ）", "（ ___ ）")
            z_qs.append({
                "id": qid,
                "num": f"Z{idx+1}",
                "type": "read_fill_blank",
                "pageNum": z_printed,
                "blankBeforeZh": pre,
                "blankAfterZh": post,
                "blankPinyin": py,
                "promptZh": p_zh,
                "promptPinyin": py,
                "promptVi": vi,
                "options": opts,
                "acceptedAnswers": [ans],
                "hintVi": hint,
                "explanationVi": expl,
            })
            z_q_ovs.append({
                "questionId": qid,
                "kind": "blank_pick",
                "pickChoices": pick_choices,
                "boxRect": boxes[idx]["boxRect"],
                "infoPos": boxes[idx]["infoPos"],
            })

        z_sec = {
            "id": f"hsk2-l{l}-zici",
            "skill": "reading",
            "badge": "Từ vựng",
            "titleVi": "Mở rộng từ ghép · Chọn từ hoàn thành câu",
            "titleZh": "小语讲堂 · 字词拓展",
            "pageRange": f"Tr. {z_printed}",
            "guideVi": "Xem cách ghép 2 chữ quen thuộc ở Mục 3 để tạo từ mới, rồi chạm vào ô ( ) ở Mục 5 để chọn từ điền vào câu.",
            "sharedBank": opts,
            "questions": z_qs,
        }
        z_page = {
            "pdfPage": z_pdf,
            "printedPage": z_printed,
            "skill": "reading",
            "sectionBadge": "Từ vựng · Mở rộng từ ghép",
            "sectionGuideVi": "Xem từ ghép mới ở Mục 3 rồi chạm vào ô trống ( ) ở Mục 5 để chọn từ điền câu.",
            "cropY": z_crop_y,
            "sectionAudioPins": [],
            "lineCues": [],
            "questionOverlays": z_q_ovs,
        }

        # Prepend (idempotent replace if already present)
        ov_pages = [p for p in data["overlay"]["pages"] if p.get("pdfPage") != z_pdf]
        ov_pages.insert(0, z_page)
        data["overlay"]["pages"] = ov_pages

        ws_secs = [s for s in data["worksheet"]["sections"] if s.get("id") != f"hsk2-l{l}-zici"]
        ws_secs.insert(0, z_sec)
        data["worksheet"]["sections"] = ws_secs

        # Fill missing promptZh + promptPinyin on Q14-17 and Q28-30
        for s in data["worksheet"]["sections"]:
            for q in s["questions"]:
                if q["type"] in ("read_fill_blank", "write_pinyin_hanzi") and not str(q["id"]).startswith(f"hsk2-l{l}-zici-"):
                    bz = q.get("blankBeforeZh", "")
                    az = q.get("blankAfterZh", "")
                    bp = q.get("blankPinyin", "")
                    if not q.get("promptZh") and (bz or az):
                        if bz.endswith("（") and az.startswith("）"):
                            q["promptZh"] = f"{bz[:-1]}（ ___ ）{az[1:]}"
                        else:
                            q["promptZh"] = f"{bz} ___ {az}"
                        hanzi_filled += 1
                    if not q.get("promptPinyin") and bp:
                        q["promptPinyin"] = bp

        with open(bpath, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
            f.write("\n")

        # Audit PNG (cropped to top 35..96)
        H, W, _ = rgb.shape
        im = Image.fromarray(rgb)
        draw = ImageDraw.Draw(im)
        for qov in z_q_ovs:
            br = qov["boxRect"]
            x1, y1 = int(br["x"] * W / 100), int(br["y"] * H / 100)
            x2, y2 = int((br["x"] + br["w"]) * W / 100), int((br["y"] + br["h"]) * H / 100)
            draw.rectangle([x1, y1, x2, y2], outline=(220, 38, 38), width=3)
            ip = qov["infoPos"]
            ix, iy = int(ip["x"] * W / 100), int(ip["y"] * H / 100)
            draw.ellipse([ix - 12, iy - 12, ix + 12, iy + 12], outline=(37, 99, 235), width=3)
        im_crop = im.crop((0, int(H * 0.35), W, int(H * 0.96)))
        im_crop.save(os.path.join(AUDIT_DIR, f"zici_L{l:02d}_p{z_pdf}.png"))
        zici_pages_checked += 1

    print(f"[HSK2 L01-15] Upgraded {zici_pages_checked} zici pages (+45 Qs), filled {hanzi_filled} promptZh items.")


if __name__ == "__main__":
    main()
