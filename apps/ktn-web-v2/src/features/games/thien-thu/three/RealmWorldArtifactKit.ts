import * as THREE from 'three';
import { assertZeroDragonCompliance } from '../data/thienThuStageData';
import type { RealmId } from '../types/thienThu.types';
import { buildCuppedPetalGeometry, getSharedStandardMaterial } from './BotanicalAndCraftKit';
import { POPUP_WORLD_ATLAS_ENTRIES } from './PopupAtlasManifest';
import {
  buildBatchedPopUpWorldLayer,
  createPopUpStandeeGroup,
  type WorldPopUpPlacement,
} from './PopUpStandeeKit';
import { mergeColoredGeometries, paintGeometry } from './RadicalSculptureKit';

export interface WorldArtifactMeta {
  id: string;
  indexInRealm: number;
  realm: RealmId;
  groupLabelVi: string;
  nameVi: string;
  descriptionVi: string;
  animated?: boolean;
}

export interface ArtifactBuckets {
  matte: THREE.BufferGeometry[];
  glossy: THREE.BufferGeometry[];
  foliage: THREE.BufferGeometry[];
  emissive: THREE.BufferGeometry[];
}

export const REALM_WORLD_ARTIFACTS_150: WorldArtifactMeta[] = [
  // ================= THỦY GIỚI (50 MÓN) =================
  { id: 'w_01_lotus_leaf_mature', indexInRealm: 1, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Lá sen già 14 múi đọng sương', descriptionVi: 'Phiến lá sen rộng bản viền lượn sóng nhẹ đọng giọt sương trong.' },
  { id: 'w_02_lotus_leaf_funnel', indexInRealm: 2, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Lá sen non cuốn phễu vươn cuống', descriptionVi: 'Lá sen non khum hình phễu hứng sương mai trên cuống cong.' },
  { id: 'w_03_lotus_leaf_notch', indexInRealm: 3, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Lá sen khuyết rách chữ V', descriptionVi: 'Lá sen tròn có rãnh khuyết tự nhiên tạo điểm nhấn trên mặt nước.' },
  { id: 'w_04_waterlily_heart_leaf', indexInRealm: 4, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Lá súng tim viền tím đồng', descriptionVi: 'Phiến lá súng hình trái tim chuyển sắc xanh ngọc sang tím đồng.' },
  { id: 'w_05_duckweed_mat', indexInRealm: 5, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Thảm bèo tấm xanh nổi', descriptionVi: 'Cụm bèo tấm li ti kết thành mảng xanh dịu trên vùng nước lặng.' },
  { id: 'w_06_water_hyacinth', indexInRealm: 6, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Khóm lục bình nở hoa tím', descriptionVi: 'Bẹ lá phồng xốp nổi nước cùng chùm hoa lục bình tím nhạt.' },
  { id: 'w_07_reed_plumes', indexInRealm: 7, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Khóm sậy & bông lau trắng bạc', descriptionVi: 'Bụi cỏ sậy mảnh vươn ngọn bông lau mềm mại ven bờ cát.' },
  { id: 'w_08_cattail_reeds', indexInRealm: 8, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Cụm cỏ nến nâu', descriptionVi: 'Thân lá xanh dài điểm bắp cỏ nến nâu mịn dựng đứng ven hồ.' },
  { id: 'w_09_bank_bamboo', indexInRealm: 9, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Khóm trúc bờ nước đốt nổi', descriptionVi: 'Những thân trúc xanh ngọc có đốt rõ rủ lá mát bên bến nước.' },
  { id: 'w_10_hornwort_cluster', indexInRealm: 10, realm: 'water', groupLabelVi: 'Lá & Thủy sinh', nameVi: 'Rong đuôi chồn ngọc xanh', descriptionVi: 'Cụm thủy thảo mềm uốn lượn dưới đáy nước trong veo.' },

  { id: 'w_11_lotus_bud_pink', indexInRealm: 11, realm: 'water', groupLabelVi: 'Hoa đầm sen', nameVi: 'Nụ sen hồng chúm chím', descriptionVi: 'Nụ sen non thuôn tròn đầu cánh phớt hồng rạng rỡ.' },
  { id: 'w_12_lotus_half_bloom', indexInRealm: 12, realm: 'water', groupLabelVi: 'Hoa đầm sen', nameVi: 'Sen hồng bán khai 8 cánh', descriptionVi: 'Tám cánh sen hồng vừa hé mở ôm nhẹ phần nhụy vàng ấm.' },
  { id: 'w_13_lotus_full_bloom', indexInRealm: 13, realm: 'water', groupLabelVi: 'Hoa đầm sen', nameVi: 'Đại liên hoa 18 cánh mãn khai', descriptionVi: 'Bông sen lớn xòe nhiều lớp cánh bao quanh đài sen vàng.' },
  { id: 'w_14_lotus_seed_pod', indexInRealm: 14, realm: 'water', groupLabelVi: 'Hoa đầm sen', nameVi: 'Đài sen xanh đầy hạt vàng', descriptionVi: 'Bát sen xanh hình nón ngược nổi bật những hạt sen vàng bùi.' },
  { id: 'w_15_white_lotus', indexInRealm: 15, realm: 'water', groupLabelVi: 'Hoa đầm sen', nameVi: 'Bạch liên hoa trắng ngà', descriptionVi: 'Đóa sen trắng thanh khiết điểm nhụy vàng kem tinh tế.' },
  { id: 'w_16_purple_night_lily', indexInRealm: 16, realm: 'water', groupLabelVi: 'Hoa đầm sen', nameVi: 'Súng đêm tím sao 12 cánh', descriptionVi: 'Hoa súng tím thẫm cánh nhọn như sao tỏa ánh nhụy vàng.' },
  { id: 'w_17_sunny_yellow_lily', indexInRealm: 17, realm: 'water', groupLabelVi: 'Hoa đầm sen', nameVi: 'Súng vàng nắng rực rỡ', descriptionVi: 'Bông súng vàng tươi nổi bật trên vùng nước nông đầy nắng.' },
  { id: 'w_18_drifting_petals', indexInRealm: 18, realm: 'water', groupLabelVi: 'Hoa đầm sen', nameVi: 'Cụm cánh sen hồng rụng trôi', descriptionVi: 'Vài cánh hoa sen rời nhẹ trôi theo làn sóng nước gợn.' },

  { id: 'w_19_koi_kohaku', indexInRealm: 19, realm: 'water', groupLabelVi: 'Sinh vật đầm nước', nameVi: 'Cá chép Koi đỏ trắng Kohaku', descriptionVi: 'Chú cá chép đỏ cam pha trắng thân thiện bơi lượn quanh sen.' },
  { id: 'w_20_koi_yamabuki', indexInRealm: 20, realm: 'water', groupLabelVi: 'Sinh vật đầm nước', nameVi: 'Cá chép Koi vàng óng Yamabuki', descriptionVi: 'Cá chép vàng ánh kim lấp lánh dưới làn nước ngọc lam.' },
  { id: 'w_21_minnow_trio', indexInRealm: 21, realm: 'water', groupLabelVi: 'Sinh vật đầm nước', nameVi: 'Đàn 3 cá nhỏ bơi chụm', descriptionVi: 'Ba chú cá bạc nhỏ nối đuôi nhau lướt qua bãi cát nông.' },
  { id: 'w_22_pond_turtle', indexInRealm: 22, realm: 'water', groupLabelVi: 'Sinh vật đầm nước', nameVi: 'Rùa nước phơi nắng trên đá rêu', descriptionVi: 'Chú rùa nhỏ mai xanh lục bảo nghỉ ngơi trên tảng đá rêu.' },
  { id: 'w_23_snail_crab_pebble', indexInRealm: 23, realm: 'water', groupLabelVi: 'Sinh vật đầm nước', nameVi: 'Ốc xoắn & cua nhỏ nấp khe sỏi', descriptionVi: 'Ốc vỏ xoắn vàng nâu và cua đồng nhỏ nấp bên cụm sỏi cuội.' },
  { id: 'w_24_frog_on_pad', indexInRealm: 24, realm: 'water', groupLabelVi: 'Sinh vật đầm nước', nameVi: 'Ếch xanh dễ thương ngồi lá sen', descriptionVi: 'Bạn ếch cốm tròn mắt sáng ngồi hóng gió trên phiến lá sen.' },
  { id: 'w_25_dragonfly_reed', indexInRealm: 25, realm: 'water', groupLabelVi: 'Sinh vật đầm nước', nameVi: 'Chuồn chuồn cánh mỏng đậu lau', descriptionVi: 'Chú chuồn chuồn xanh ngọc vươn bốn cánh mỏng đậu ngọn lau.', animated: true },
  { id: 'w_26_pond_duck', indexInRealm: 26, realm: 'water', groupLabelVi: 'Sinh vật đầm nước', nameVi: 'Vịt trời nhỏ lững lờ rẽ sóng', descriptionVi: 'Vịt con đầu xanh lục bảo mỏ cam lướt êm trên mặt hồ.', animated: true },

  { id: 'w_27_stilt_house_pavilion', indexInRealm: 27, realm: 'water', groupLabelVi: 'Kiến trúc bến nước', nameVi: 'Nhà sàn gỗ mái ngói xanh ngọc', descriptionVi: 'Tiểu đình nhà sàn gỗ mật ong có lan can con tiện ven sông.' },
  { id: 'w_28_wooden_pier', indexInRealm: 28, realm: 'water', groupLabelVi: 'Kiến trúc bến nước', nameVi: 'Cầu tàu ván gỗ đóng cọc', descriptionVi: 'Sàn gỗ ghép ván đóng cọc vững chãi vươn ra đón thuyền cập bến.' },
  { id: 'w_29_mooring_bollard', indexInRealm: 29, realm: 'water', groupLabelVi: 'Kiến trúc bến nước', nameVi: 'Cọc buộc thuyền quấn dây gai', descriptionVi: 'Cọc gỗ tròn quấn nhiều vòng dây thừng gai chắc chắn bên mép bến.' },
  { id: 'w_30_moored_skiff', indexInRealm: 30, realm: 'water', groupLabelVi: 'Kiến trúc bến nước', nameVi: 'Xuồng ba lá gỗ neo dây', descriptionVi: 'Chiếc xuồng gỗ nhỏ ghép ván buộc sẵn dưới chân cầu tàu.' },
  { id: 'w_31_bamboo_footbridge', indexInRealm: 31, realm: 'water', groupLabelVi: 'Kiến trúc bến nước', nameVi: 'Cầu tre cong nhỏ nối bãi cạn', descriptionVi: 'Nhịp cầu tre uốn vòm nhẹ bắc qua lạch nước nông ven bờ.' },
  { id: 'w_32_heart_lamp_tower', indexInRealm: 32, realm: 'water', groupLabelVi: 'Kiến trúc bến nước', nameVi: 'Thạch Đăng Tâm Hỏa đài sen đá', descriptionVi: 'Đèn đá cổ chạm đài sen hai tầng tỏa ánh lửa ấm áp.' },
  { id: 'w_33_moss_stone_lantern', indexInRealm: 33, realm: 'water', groupLabelVi: 'Kiến trúc bến nước', nameVi: 'Đèn đá cột thấp phủ rêu', descriptionVi: 'Trụ đèn đá rêu xanh soi sáng lối nhỏ sát mép nước.' },
  { id: 'w_34_jetty_arch_gate', indexInRealm: 34, realm: 'water', groupLabelVi: 'Kiến trúc bến nước', nameVi: 'Cổng bến gỗ nhỏ mái ngói xanh', descriptionVi: 'Khung cổng gỗ chào khách cập bến với mái ngói xanh thanh thoát.' },

  { id: 'w_35_woven_fish_trap', indexInRealm: 35, realm: 'water', groupLabelVi: 'Ngư cụ & Đời sống', nameVi: 'Lờ tre đan mắt cáo bắt cá', descriptionVi: 'Chiếc lờ hình trụ đan nan tre thủ công đặt gần khóm sậy.' },
  { id: 'w_36_conical_fish_scoop', indexInRealm: 36, realm: 'water', groupLabelVi: 'Ngư cụ & Đời sống', nameVi: 'Nơm úp cá bằng tre', descriptionVi: 'Nơm tre hình nón cụt buộc vành mây dựng trên bãi cạn.' },
  { id: 'w_37_lotus_wicker_basket', indexInRealm: 37, realm: 'water', groupLabelVi: 'Ngư cụ & Đời sống', nameVi: 'Thúng nan đựng bó hoa sen', descriptionVi: 'Thúng mây đan tròn đựng bó hoa sen hồng vừa hái sáng sớm.' },
  { id: 'w_38_jade_rain_jar', indexInRealm: 38, realm: 'water', groupLabelVi: 'Ngư cụ & Đời sống', nameVi: 'Vò gốm men xanh ngọc hứng mưa', descriptionVi: 'Chum vò gốm men ngọc bóng mịn đặt bên hiên nhà sàn.' },
  { id: 'w_39_bamboo_punt_pole', indexInRealm: 39, realm: 'water', groupLabelVi: 'Ngư cụ & Đời sống', nameVi: 'Sào tre dài chống thuyền', descriptionVi: 'Cây sào tre có đốt thẳng gác nghiêng trên sàn gỗ cầu tàu.' },
  { id: 'w_40_wooden_paddle', indexInRealm: 40, realm: 'water', groupLabelVi: 'Ngư cụ & Đời sống', nameVi: 'Mái chèo gỗ thủ công', descriptionVi: 'Chiếc mái chèo bản dẹt tiện tay mượt mà đặt cạnh bến đò.' },
  { id: 'w_41_conical_hat_stool', indexInRealm: 41, realm: 'water', groupLabelVi: 'Ngư cụ & Đời sống', nameVi: 'Nón lá tre đặt trên ghế gỗ', descriptionVi: 'Chiếc nón lá nan vàng đặt gọn trên đôn gỗ bốn chân nhỏ.' },
  { id: 'w_42_wooden_wash_tub', indexInRealm: 42, realm: 'water', groupLabelVi: 'Ngư cụ & Đời sống', nameVi: 'Thùng gỗ đai đồng trên bến', descriptionVi: 'Chậu thùng ghép gỗ quấn đai đồng chứa đầy nước trong.' },

  { id: 'w_43_pink_lotus_lantern', indexInRealm: 43, realm: 'water', groupLabelVi: 'Ánh sáng & Đáy sông', nameVi: 'Hoa đăng giấy sen hồng phát sáng', descriptionVi: 'Đèn hoa đăng giấy cánh sen thả trôi tỏa ánh vàng cam dịu.' },
  { id: 'w_44_square_wood_lantern', indexInRealm: 44, realm: 'water', groupLabelVi: 'Ánh sáng & Đáy sông', nameVi: 'Hoa đăng gỗ vuông bốn mặt', descriptionVi: 'Đèn lồng gỗ vuông giấy dầu đặt nổi ấm áp ở góc bến.' },
  { id: 'w_45_oval_hanging_lantern', indexInRealm: 45, realm: 'water', groupLabelVi: 'Ánh sáng & Đáy sông', nameVi: 'Đèn lồng bầu dục vàng treo cột', descriptionVi: 'Cột móc gỗ treo đèn lồng giấy vàng ấm soi bóng nước.' },
  { id: 'w_46_two_tone_moss_rock', indexInRealm: 46, realm: 'water', groupLabelVi: 'Ánh sáng & Đáy sông', nameVi: 'Tảng đá cuội phủ rêu hai tông', descriptionVi: 'Đá cuội sông bo tròn phủ chỏm rêu xanh mịn hai sắc độ.' },
  { id: 'w_47_zen_pebble_stack', indexInRealm: 47, realm: 'water', groupLabelVi: 'Ánh sáng & Đáy sông', nameVi: 'Tháp 3 viên đá cuội thiền', descriptionVi: 'Ba viên cuội dẹt xếp chồng cân bằng thanh tịnh ven suối.' },
  { id: 'w_48_white_sandbar_pebbles', indexInRealm: 48, realm: 'water', groupLabelVi: 'Ánh sáng & Đáy sông', nameVi: 'Cụm sỏi trắng bãi cát cạn', descriptionVi: 'Mảng cát vàng mịn điểm những viên sỏi trắng nhẵn bóng.' },
  { id: 'w_49_shells_sand_star', indexInRealm: 49, realm: 'water', groupLabelVi: 'Ánh sáng & Đáy sông', nameVi: 'Vỏ sò & hình sao cát nhỏ', descriptionVi: 'Cụm vỏ sò nhỏ nằm cạnh tiểu cảnh sao cát nhạt trên bãi nông.' },
  { id: 'w_50_potted_mini_lotus', indexInRealm: 50, realm: 'water', groupLabelVi: 'Ánh sáng & Đáy sông', nameVi: 'Chum sen kiểng gốm nâu', descriptionVi: 'Chậu gốm men nâu trồng khóm lá sen mini đặt cạnh hiên nhà.' },

  // ================= LỤC GIỚI (50 MÓN) =================
  { id: 'l_01_ginkgo_tree', indexInRealm: 1, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Cây Ngân Hạnh lá quạt vàng', descriptionVi: 'Cây thân nâu vươn tán lá Ngân Hạnh vàng rực nắng thu.' },
  { id: 'l_02_autumn_maple_tree', indexInRealm: 2, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Cây Phong thu đỏ cam nhiều tầng', descriptionVi: 'Tán lá Phong xếp tầng sắc đỏ cam ấm áp đặc trưng Lục Giới.' },
  { id: 'l_03_persimmon_tree', indexInRealm: 3, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Cây Hồng giòn trĩu quả cam đỏ', descriptionVi: 'Cành cây thu thưa lá treo đầy những trái hồng cam mọng.' },
  { id: 'l_04_rock_pine_tree', indexInRealm: 4, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Cây Tùng thấp bám mỏm đá', descriptionVi: 'Dáng tùng cổ thụ nhỏ mọc vững vàng trên phiến đá rêu.' },
  { id: 'l_05_tall_bamboo_clump', indexInRealm: 5, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Khóm trúc xanh cao có đốt', descriptionVi: 'Rặng trúc thẳng tắp rung rinh ven hàng rào Xóm Bếp.' },
  { id: 'l_06_chrysanthemum_bush', indexInRealm: 6, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Bụi Hoàng Cúc thu nở dày', descriptionVi: 'Khóm hoa cúc vàng mật ong tròn trịa bên góc thềm đá.' },
  { id: 'l_07_hydrangea_clump', indexInRealm: 7, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Cụm hoa cẩm tú cầu đồng nội', descriptionVi: 'Những chùm hoa cầu hồng phấn xanh dịu xen giữa tán lá rậm.' },
  { id: 'l_08_creek_ferns', indexInRealm: 8, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Khóm dương xỉ xanh ven suối', descriptionVi: 'Tàu lá dương xỉ xòe tỏa mượt mà nơi mép nước ẩm.' },
  { id: 'l_09_golden_slope_grass', indexInRealm: 9, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Bụi cỏ lau vàng triền dốc', descriptionVi: 'Khóm cỏ thu vàng óng mọc theo các bậc gờ đất ruộng.' },
  { id: 'l_10_stump_mushrooms', indexInRealm: 10, realm: 'land', groupLabelVi: 'Cây thu & Hoa cỏ', nameVi: 'Cụm nấm gỗ nâu đỏ quanh gốc mục', descriptionVi: 'Gốc cây cũ ôm cụm nấm mũ nâu cam dễ thương ven bìa rừng.' },

  { id: 'l_11_golden_rice_clump', indexInRealm: 11, realm: 'land', groupLabelVi: 'Ruộng & Mùa gặt', nameVi: 'Khóm lúa chín vàng trĩu bông', descriptionVi: 'Bụi lúa trĩu bông cong rũ rực vàng khắp ruộng bậc thang.' },
  { id: 'l_12_green_seedling_bed', indexInRealm: 12, realm: 'land', groupLabelVi: 'Ruộng & Mùa gặt', nameVi: 'Cụm mạ non xanh mướt', descriptionVi: 'Thảm mạ non thẳng đều trên ô đất ẩm đầu vụ cấy.' },
  { id: 'l_13_tied_straw_sheaf', indexInRealm: 13, realm: 'land', groupLabelVi: 'Ruộng & Mùa gặt', nameVi: 'Bó rơm vàng buộc lạt dựng đứng', descriptionVi: 'Bó rơm nếp cột ngang eo phơi nắng bên bờ ruộng gặt xong.' },
  { id: 'l_14_mushroom_haystack', indexInRealm: 14, realm: 'land', groupLabelVi: 'Ruộng & Mùa gặt', nameVi: 'Đống rơm lớn hình nấm', descriptionVi: 'Cây rơm tròn ấm áp cao quá đầu người cạnh chòi canh.' },
  { id: 'l_15_straw_scarecrow', indexInRealm: 15, realm: 'land', groupLabelVi: 'Ruộng & Mùa gặt', nameVi: 'Bù nhìn rơm đội nón lá giữ ruộng', descriptionVi: 'Bạn bù nhìn áo rơm đội nón lá mỉm cười trông lúa chín.' },
  { id: 'l_16_bamboo_shoulder_pole', indexInRealm: 16, realm: 'land', groupLabelVi: 'Ruộng & Mùa gặt', nameVi: 'Đôi thúng gánh thóc đòn gánh tre', descriptionVi: 'Đòn gánh tre uốn nhẹ gánh đôi thúng đầy thóc vàng ươm.' },
  { id: 'l_17_pumpkin_patch', indexInRealm: 17, realm: 'land', groupLabelVi: 'Ruộng & Mùa gặt', nameVi: 'Cụm bí ngô cam tròn có dây leo', descriptionVi: 'Những trái bí đỏ tròn múi đặt trên vạt dây xanh mướt.' },
  { id: 'l_18_cabbage_row', indexInRealm: 18, realm: 'land', groupLabelVi: 'Ruộng & Mùa gặt', nameVi: 'Luống bắp cải xanh xếp hàng', descriptionVi: 'Luống đất gọn trồng sáu bắp cải cuộn lá xanh tươi ngon.' },
  { id: 'l_19_bamboo_aqueduct', indexInRealm: 19, realm: 'land', groupLabelVi: 'Ruộng & Mùa gặt', nameVi: 'Máng dẫn nước ống tre chẻ đôi', descriptionVi: 'Đường ống tre ghép chân chữ X dẫn nước suối tưới ruộng.' },

  { id: 'l_20_kitchen_cottage_mini', indexInRealm: 20, realm: 'land', groupLabelVi: 'Kiến trúc Xóm Bếp', nameVi: 'Nhà Xóm Bếp mái ngói đất nung', descriptionVi: 'Ngôi nhà tường gỗ ấm mái đất nung đặc trưng miền đồi.' },
  { id: 'l_21_timber_arch_bridge', indexInRealm: 21, realm: 'land', groupLabelVi: 'Kiến trúc Xóm Bếp', nameVi: 'Cầu vòm gỗ mộc bắc suối', descriptionVi: 'Nhịp cầu vòm gỗ ghép ván chắc chắn nối liền hai triền đồi.' },
  { id: 'l_22_bamboo_waterwheel', indexInRealm: 22, realm: 'land', groupLabelVi: 'Kiến trúc Xóm Bếp', nameVi: 'Guồng nước tre 10 ống bương', descriptionVi: 'Bánh xe guồng nước tre múc từng ống nước trong bên khe suối.' },
  { id: 'l_23_stone_village_well', indexInRealm: 23, realm: 'land', groupLabelVi: 'Kiến trúc Xóm Bếp', nameVi: 'Giếng đá tròn có mái & gầu gỗ', descriptionVi: 'Giếng đá cổ xây cuội xám có mái che gỗ và chiếc gầu múc nước.' },
  { id: 'l_24_wooden_yard_fence', indexInRealm: 24, realm: 'land', groupLabelVi: 'Kiến trúc Xóm Bếp', nameVi: 'Đoạn hàng rào gỗ mộc quây sân', descriptionVi: 'Hàng rào cọc gỗ đơn sơ quây quanh vườn hoa trước nhà.' },
  { id: 'l_25_cobble_patio_cluster', indexInRealm: 25, realm: 'land', groupLabelVi: 'Kiến trúc Xóm Bếp', nameVi: 'Cụm lát sân đá cuội ghép ô ấm', descriptionVi: 'Mảng đá cuội lát sân tông vàng kem xếp khít ấm chân.' },
  { id: 'l_26_bamboo_garden_arch', indexInRealm: 26, realm: 'land', groupLabelVi: 'Kiến trúc Xóm Bếp', nameVi: 'Cổng vòm tre lối vào vườn', descriptionVi: 'Cổng vòm uốn bằng thân trúc vàng đón người ghé thăm Xóm Bếp.' },
  { id: 'l_27_field_watchtower', indexInRealm: 27, realm: 'land', groupLabelVi: 'Kiến trúc Xóm Bếp', nameVi: 'Chòi canh ruộng 4 cột mái ngói', descriptionVi: 'Chòi gỗ bốn cột thoáng mát nơi nông dân nghỉ trưa trông lúa.' },

  { id: 'l_28_double_clay_stove', indexInRealm: 28, realm: 'land', groupLabelVi: 'Bếp lửa & Đồ gốm', nameVi: 'Bếp đất nung hai họng bốc khói', descriptionVi: 'Chiếc bếp đất nung đỏ có ống khói trắng tỏa hơi ấm gian sân.' },
  { id: 'l_29_simmering_clay_pot', indexInRealm: 29, realm: 'land', groupLabelVi: 'Bếp lửa & Đồ gốm', nameVi: 'Nồi đất đậy vung trên bếp than', descriptionVi: 'Nồi đất nung có tai quai đậy vung đặt trên bếp lò hồng.' },
  { id: 'l_30_brown_glazed_jar', indexInRealm: 30, realm: 'land', groupLabelVi: 'Bếp lửa & Đồ gốm', nameVi: 'Chum gốm men nâu lớn ủ tương', descriptionVi: 'Chiếc chum sành men nâu bóng đậm đặc trưng góc sân bếp.' },
  { id: 'l_31_narrow_neck_amphora', indexInRealm: 31, realm: 'land', groupLabelVi: 'Bếp lửa & Đồ gốm', nameVi: 'Vò gốm cổ hẹp miệng loe', descriptionVi: 'Bình gốm đất nung dáng thon có tay quai đặt bên thềm.' },
  { id: 'l_32_stacked_firewood', indexInRealm: 32, realm: 'land', groupLabelVi: 'Bếp lửa & Đồ gốm', nameVi: 'Đống củi khô xếp gọn', descriptionVi: 'Những thanh củi bổ đôi xếp tam giác ngay ngắn bên bếp lò.' },
  { id: 'l_33_chopping_block_axe', indexInRealm: 33, realm: 'land', groupLabelVi: 'Bếp lửa & Đồ gốm', nameVi: 'Thớt gỗ lớn & chiếc rìu nhỏ', descriptionVi: 'Khúc gỗ tròn làm thớt kèm chiếc rìu sắt cán gỗ nhỏ gọn.' },
  { id: 'l_34_stone_flour_mill', indexInRealm: 34, realm: 'land', groupLabelVi: 'Bếp lửa & Đồ gốm', nameVi: 'Cối xay bột đá tròn hai thớt', descriptionVi: 'Cối đá xanh hai tầng có tay quay gỗ xay gạo nếp thơm.' },
  { id: 'l_35_drying_bamboo_tray', indexInRealm: 35, realm: 'land', groupLabelVi: 'Bếp lửa & Đồ gốm', nameVi: 'Nong tre phơi thóc vàng & ớt đỏ', descriptionVi: 'Chiếc nong tre rộng vành phơi hạt ngô thóc và trái ớt chín.' },
  { id: 'l_36_post_courtyard_lamp', indexInRealm: 36, realm: 'land', groupLabelVi: 'Bếp lửa & Đồ gốm', nameVi: 'Đèn treo cột sân gỗ tỏa ấm', descriptionVi: 'Trụ gỗ gắn thanh ngang treo chiếc đèn lồng tỏa ánh sáng dịu.' },

  { id: 'l_37_spotted_deer_cart', indexInRealm: 37, realm: 'land', groupLabelVi: 'Sinh vật & Xe cộ', nameVi: 'Hươu gỗ sao kéo xe 4 bánh', descriptionVi: 'Mẫu thu nhỏ Lộc Xa hươu gỗ sao hiền hòa kéo thùng xe gỗ.' },
  { id: 'l_38_hen_and_chicks', indexInRealm: 38, realm: 'land', groupLabelVi: 'Sinh vật & Xe cộ', nameVi: 'Gà mái & 2 gà con mổ thóc', descriptionVi: 'Cô gà mái nâu ấm dẫn hai chú gà bông vàng lon ton sân bếp.', animated: true },
  { id: 'l_39_sleeping_tabby_cat', indexInRealm: 39, realm: 'land', groupLabelVi: 'Sinh vật & Xe cộ', nameVi: 'Mèo mướp cuộn tròn ngủ nắng', descriptionVi: 'Chú mèo mướp vằn cam cuộn tròn lim dim sưởi nắng sớm.' },
  { id: 'l_40_autumn_butterflies', indexInRealm: 40, realm: 'land', groupLabelVi: 'Sinh vật & Xe cộ', nameVi: 'Đôi bướm vàng thu bay quanh hoa', descriptionVi: 'Hai chú bướm vàng thu rập rờn trên khóm hoa đồng nội.', animated: true },
  { id: 'l_41_sparrow_on_post', indexInRealm: 41, realm: 'land', groupLabelVi: 'Sinh vật & Xe cộ', nameVi: 'Chim sẻ nâu đậu cọc gỗ', descriptionVi: 'Chú chim sẻ nhỏ tròn xoe đậu trên đầu cọc hàng rào gỗ.' },
  { id: 'l_42_silver_creek_fish', indexInRealm: 42, realm: 'land', groupLabelVi: 'Sinh vật & Xe cộ', nameVi: 'Cá suối bạc nhỏ bơi lượn', descriptionVi: 'Đôi cá suối vảy bạc lượn lờ trong dòng nước mát.' },
  { id: 'l_43_grain_wheelbarrow', indexInRealm: 43, realm: 'land', groupLabelVi: 'Sinh vật & Xe cộ', nameVi: 'Xe cút kít gỗ một bánh chở lúa', descriptionVi: 'Xe đẩy gỗ một bánh chở đầy bó lúa mới thu hoạch.' },

  { id: 'l_44_trail_stepping_stones', indexInRealm: 44, realm: 'land', groupLabelVi: 'Đường mòn & Suối', nameVi: 'Bộ 4 viên đá cuội bước chân', descriptionVi: 'Bốn phiến đá dẹt lát lối đi mềm mại giữa thảm cỏ.' },
  { id: 'l_45_stream_moss_boulder', indexInRealm: 45, realm: 'land', groupLabelVi: 'Đường mòn & Suối', nameVi: 'Tảng đá phủ rêu hai tông bờ suối', descriptionVi: 'Đá lớn bờ suối phủ lớp rêu nhung xanh thẫm.' },
  { id: 'l_46_wooden_signpost', indexInRealm: 46, realm: 'land', groupLabelVi: 'Đường mòn & Suối', nameVi: 'Cọc chỉ đường bằng gỗ mộc', descriptionVi: 'Trụ gỗ gắn hai mũi tên mộc mạc chỉ lối sang cầu suối.' },
  { id: 'l_47_fallen_ginkgo_leaves', indexInRealm: 47, realm: 'land', groupLabelVi: 'Đường mòn & Suối', nameVi: 'Lá ngân hạnh vàng rơi rải cỏ', descriptionVi: 'Cụm lá quạt vàng rơi xào xạc trên mô cỏ nhỏ ven đường.' },
  { id: 'l_48_hollow_moss_log', indexInRealm: 48, realm: 'land', groupLabelVi: 'Đường mòn & Suối', nameVi: 'Khúc gỗ mục phủ rêu xanh', descriptionVi: 'Thân gỗ rỗng phủ thảm rêu tươi giữ ẩm triền đồi.' },
  { id: 'l_49_creekbed_pebble_cluster', indexInRealm: 49, realm: 'land', groupLabelVi: 'Đường mòn & Suối', nameVi: 'Cụm sỏi cuội tròn đáy suối', descriptionVi: 'Nhóm sỏi tròn nhiều cỡ xếp tự nhiên bên bờ nước cạn.' },
  { id: 'l_50_low_tea_table', indexInRealm: 50, realm: 'land', groupLabelVi: 'Đường mòn & Suối', nameVi: 'Bàn trà gỗ thấp & ấm tích đất', descriptionVi: 'Chiếc bàn trà nhỏ xinh đặt sẵn ấm đất nung nghỉ chân.' },

  // ================= THIÊN GIỚI (50 MÓN · 0% RỒNG) =================
  { id: 's_01_faceted_jade_island', indexInRealm: 1, realm: 'sky', groupLabelVi: 'Địa chất Thanh Lục', nameVi: 'Đảo đá vôi Thanh Lục vát cạnh', descriptionVi: 'Khối đảo nổi vát cạnh đá ngọc phủ thảm cỏ rêu tươi mát.' },
  { id: 's_02_jade_mountain_peak', indexInRealm: 2, realm: 'sky', groupLabelVi: 'Địa chất Thanh Lục', nameVi: 'Đỉnh núi ngọc bích nhọn vươn cao', descriptionVi: 'Khối núi chóp nhọn Thanh Lục đứng gác nơi chân trời mây.' },
  { id: 's_03_floating_rock_pillar', indexInRealm: 3, realm: 'sky', groupLabelVi: 'Địa chất Thanh Lục', nameVi: 'Mỏm thạch trụ nổi mini', descriptionVi: 'Trụ đá mảnh lơ lửng mang chỏm rêu xanh bên rìa đảo lớn.' },
  { id: 's_04_emerald_crystals', indexInRealm: 4, realm: 'sky', groupLabelVi: 'Địa chất Thanh Lục', nameVi: 'Cụm pha lê ngọc lục bảo', descriptionVi: 'Chùm tinh thể lục giác trong suốt tỏa sáng xanh ngọc dịu.' },
  { id: 's_05_rounded_cloud_stones', indexInRealm: 5, realm: 'sky', groupLabelVi: 'Địa chất Thanh Lục', nameVi: 'Phiến đá vôi trắng bo tròn lối đi', descriptionVi: 'Những viên đá dẹt bo tròn lát lối dạo trên đỉnh đảo mây.' },
  { id: 's_06_marble_carved_stairs', indexInRealm: 6, realm: 'sky', groupLabelVi: 'Địa chất Thanh Lục', nameVi: 'Bậc thang đá cẩm thạch chạm viền', descriptionVi: 'Bậc thềm đá trắng dẫn bước lên hiên Khuê Văn Đài.' },
  { id: 's_07_taihu_scholar_rock', indexInRealm: 7, realm: 'sky', groupLabelVi: 'Địa chất Thanh Lục', nameVi: 'Tảng đá Thái Hồ uốn lượn', descriptionVi: 'Hòn non bộ đá trắng đục lỗ nghệ thuật đặt góc vườn tiên.' },
  { id: 's_08_drifting_marble_orb', indexInRealm: 8, realm: 'sky', groupLabelVi: 'Địa chất Thanh Lục', nameVi: 'Quả cầu vân thạch trôi quanh đảo', descriptionVi: 'Khối cầu đá vân kem nhẹ nhàng xoay lơ lửng cạnh mép mây.' },

  { id: 's_09_peach_blossom_tree', indexInRealm: 9, realm: 'sky', groupLabelVi: 'Thực vật tiên cảnh', nameVi: 'Cây Đào Tiên cổ thụ nở rộ', descriptionVi: 'Gốc đào uốn thế bung ngàn cánh hoa hồng phớt dịu dàng.' },
  { id: 's_10_cliff_cloud_pine', indexInRealm: 10, realm: 'sky', groupLabelVi: 'Thực vật tiên cảnh', nameVi: 'Cây Vân Tùng dáng huyền vươn đá', descriptionVi: 'Tán tùng xếp tầng vươn mình ra khoảng không tầng mây.' },
  { id: 's_11_white_jade_bamboo', indexInRealm: 11, realm: 'sky', groupLabelVi: 'Thực vật tiên cảnh', nameVi: 'Khóm Bạch Trúc thân trắng ngà', descriptionVi: 'Giống trúc tiên thân trắng ngà lá thanh khiết quanh Vọng Các.' },
  { id: 's_12_cloud_lotus_gold', indexInRealm: 12, realm: 'sky', groupLabelVi: 'Thực vật tiên cảnh', nameVi: 'Hoa Sen Mây trắng viền vàng', descriptionVi: 'Đóa sen trắng viền vàng thanh nhã nở trên thảm sương.' },
  { id: 's_13_jade_orchid_spray', indexInRealm: 13, realm: 'sky', groupLabelVi: 'Thực vật tiên cảnh', nameVi: 'Khóm hoa Lan Ngọc rủ duyên dáng', descriptionVi: 'Nhành lan ngọc lục bảo nở hoa rủ mềm từ vách đá.' },
  { id: 's_14_lingzhi_mushrooms', indexInRealm: 14, realm: 'sky', groupLabelVi: 'Thực vật tiên cảnh', nameVi: 'Bụi nấm Linh Chi hồng cam', descriptionVi: 'Cụm nấm tiên mũ xòe bóng mịn màu hồng cam dưới gốc tùng.' },
  { id: 's_15_star_moss_cushion', indexInRealm: 15, realm: 'sky', groupLabelVi: 'Thực vật tiên cảnh', nameVi: 'Thảm rêu ngọc điểm hoa sao', descriptionVi: 'Gò rêu xanh nhung điểm những bông hoa năm cánh vàng li ti.' },
  { id: 's_16_white_plum_pot', indexInRealm: 16, realm: 'sky', groupLabelVi: 'Thực vật tiên cảnh', nameVi: 'Chậu đá trồng cành mai trắng', descriptionVi: 'Chậu bonsai đặt hiên gác nở hoa mai trắng thanh tao.' },
  { id: 's_17_petal_breeze_trail', indexInRealm: 17, realm: 'sky', groupLabelVi: 'Thực vật tiên cảnh', nameVi: 'Dòng cánh hoa đào bay theo gió', descriptionVi: 'Chuỗi cánh hoa đào bay lượn uốn cong giữa các đảo.' },

  { id: 's_18_khue_van_mini_tower', indexInRealm: 18, realm: 'sky', groupLabelVi: 'Kiến trúc Khuê Văn', nameVi: 'Khuê Văn Đài 2 tầng cột son', descriptionVi: 'Mô hình gác lầu Khuê Văn hai tầng mái xanh ngọc cửa tròn vàng.' },
  { id: 's_19_hex_tea_gazebo', indexInRealm: 19, realm: 'sky', groupLabelVi: 'Kiến trúc Khuê Văn', nameVi: 'Vọng Các Lục Giác mái ngói xanh', descriptionVi: 'Lầu lục giác thoáng bốn bề cột son nơi ngắm biển mây.' },
  { id: 's_20_cloud_tam_quan_gate', indexInRealm: 20, realm: 'sky', groupLabelVi: 'Kiến trúc Khuê Văn', nameVi: 'Cổng Tam Quan Mây 3 lối đi', descriptionVi: 'Cổng tam quan gỗ son mái cong ba nhịp đón bước lên đảo.' },
  { id: 's_21_vermilion_balustrade', indexInRealm: 21, realm: 'sky', groupLabelVi: 'Kiến trúc Khuê Văn', nameVi: 'Lan can gỗ son thấp viền bờ đảo', descriptionVi: 'Đoạn lan can đỏ trầm chạm mộc giữ an toàn dọc mép vực.' },
  { id: 's_22_curved_stone_bridge', indexInRealm: 22, realm: 'sky', groupLabelVi: 'Kiến trúc Khuê Văn', nameVi: 'Cầu đá cong nhỏ nối đảo mây', descriptionVi: 'Cây cầu vòm cẩm thạch trắng nối nhịp giữa hai tầng mây.' },
  { id: 's_23_cloud_incense_censer', indexInRealm: 23, realm: 'sky', groupLabelVi: 'Kiến trúc Khuê Văn', nameVi: 'Lư hương đồng 3 chân chạm mây lành', descriptionVi: 'Đỉnh hương đồng chạm vân mây tỏa làn khói trắng thanh tịnh.' },
  { id: 's_24_cloud_carved_stele', indexInRealm: 24, realm: 'sky', groupLabelVi: 'Kiến trúc Khuê Văn', nameVi: 'Bia đá cổ khắc hoa văn mây xoắn', descriptionVi: 'Tấm bia đá đứng vững khắc nét mây cổ điển ghi dấu chữ Thiện.' },
  { id: 's_25_sky_tier_lantern', indexInRealm: 25, realm: 'sky', groupLabelVi: 'Kiến trúc Khuê Văn', nameVi: 'Thạch đăng cổ 2 tầng đứng góc đảo', descriptionVi: 'Trụ đèn đá cổ soi ánh lửa vàng ấm bên bậc tam cấp.' },

  { id: 's_26_brush_stand_rack', indexInRealm: 26, realm: 'sky', groupLabelVi: 'Văn phòng tứ bảo', nameVi: 'Giá gỗ trắc treo 3 cây bút lông', descriptionVi: 'Giá đỡ gỗ nâu sẫm treo ngay ngắn ba cây bút thư pháp.' },
  { id: 's_27_duanxi_inkstone', indexInRealm: 27, realm: 'sky', groupLabelVi: 'Văn phòng tứ bảo', nameVi: 'Nghiên mực đá tròn có mực sánh', descriptionVi: 'Nghiên đá tròn mài nhẵn chứa lòng mực đen ánh dịu.' },
  { id: 's_28_gilded_inkstick', indexInRealm: 28, realm: 'sky', groupLabelVi: 'Văn phòng tứ bảo', nameVi: 'Thỏi mực đen khắc mây vàng', descriptionVi: 'Thanh mực nén chạm họa tiết mây vàng tinh tế.' },
  { id: 's_29_xuan_paper_scroll', indexInRealm: 29, realm: 'sky', groupLabelVi: 'Văn phòng tứ bảo', nameVi: 'Cuộn giấy Tuyên Chỉ mở trên giá', descriptionVi: 'Cuộn giấy trắng trải rộng sẵn sàng viết những nét chữ đầu tiên.' },
  { id: 's_30_jade_bamboo_weight', indexInRealm: 30, realm: 'sky', groupLabelVi: 'Văn phòng tứ bảo', nameVi: 'Thanh trấn chỉ ngọc bích chạm trúc', descriptionVi: 'Thanh chặn giấy ngọc xanh khắc đốt trúc mượt mà.' },
  { id: 's_31_lotus_finial_seal', indexInRealm: 31, realm: 'sky', groupLabelVi: 'Văn phòng tứ bảo', nameVi: 'Ấn triện chu sa quai búp hoa sen', descriptionVi: 'Con dấu ngọc trắng đế đỏ chu sa có tay cầm hình búp sen tròn.' },
  { id: 's_32_guqin_stone_table', indexInRealm: 32, realm: 'sky', groupLabelVi: 'Văn phòng tứ bảo', nameVi: 'Đàn Cổ Cầm trên bàn đá chạm mây', descriptionVi: 'Cây đàn bảy dây đặt trang nhã trên bàn đá góc Vọng Các.' },
  { id: 's_33_marble_go_board', indexInRealm: 33, realm: 'sky', groupLabelVi: 'Văn phòng tứ bảo', nameVi: 'Bàn cờ vây cẩm thạch có quân cờ', descriptionVi: 'Bàn cờ vuông cẩm thạch bày sẵn các quân cờ đen trắng.' },
  { id: 's_34_jade_tea_tray', indexInRealm: 34, realm: 'sky', groupLabelVi: 'Văn phòng tứ bảo', nameVi: 'Khay gỗ đựng ấm chén trà ngọc', descriptionVi: 'Bộ ấm trà men ngọc bích ba chén nhỏ mời khách tri kỷ.' },

  { id: 's_35_peach_fluffy_cloud', indexInRealm: 35, realm: 'sky', groupLabelVi: 'Thiên tượng & Mây', nameVi: 'Đám mây hồng kem xốp nhiều tầng', descriptionVi: 'Cụm mây bông mềm mại phản chiếu ánh bình minh Thiên Giới.' },
  { id: 's_36_golden_scroll_cloud', indexInRealm: 36, realm: 'sky', groupLabelVi: 'Thiên tượng & Mây', nameVi: 'Đám mây tường vân xoắn ánh vàng', descriptionVi: 'Vân mây cổ điển uốn xoắn viền chỉ vàng may mắn.' },
  { id: 's_37_kongming_sky_lantern', indexInRealm: 37, realm: 'sky', groupLabelVi: 'Thiên tượng & Mây', nameVi: 'Đèn Khổng Minh giấy vàng bay lên', descriptionVi: 'Chiếc thiên đăng tỏa ánh sáng cam vàng bồng bềnh giữa trời.' },
  { id: 's_38_jade_wind_ribbon', indexInRealm: 38, realm: 'sky', groupLabelVi: 'Thiên tượng & Mây', nameVi: 'Dải lụa gió thanh ngọc viền vàng', descriptionVi: 'Dải lụa mềm uốn lượn dẫn luồng gió đẩy Bạch Hạc bay vút.' },
  { id: 's_39_bronze_wind_chime', indexInRealm: 39, realm: 'sky', groupLabelVi: 'Thiên tượng & Mây', nameVi: 'Chuông gió đồng treo dưới mái', descriptionVi: 'Chuông đồng cổ treo thẻ gỗ khẽ ngân vang trong gió trời.' },
  { id: 's_40_kui_star_halo', indexInRealm: 40, realm: 'sky', groupLabelVi: 'Thiên tượng & Mây', nameVi: 'Vòng sao Khuê tỏa sáng vàng nhẹ', descriptionVi: 'Ngôi sao tri thức năm cánh dịu mắt lơ lửng phía trên gác lầu.' },
  { id: 's_41_shooting_star_gem', indexInRealm: 41, realm: 'sky', groupLabelVi: 'Thiên tượng & Mây', nameVi: 'Tinh thể sao băng pha lê vàng', descriptionVi: 'Mảnh pha lê sao băng óng ánh bay nghiêng theo dải ngân hà.', animated: true },
  { id: 's_42_crescent_halo_ring', indexInRealm: 42, realm: 'sky', groupLabelVi: 'Thiên tượng & Mây', nameVi: 'Vòng hào quang trăng khuyết nhỏ', descriptionVi: 'Vầng trăng mỏng ánh ngọc trai nổi bật bên đỉnh núi xa.' },
  { id: 's_43_jade_mist_whorl', indexInRealm: 43, realm: 'sky', groupLabelVi: 'Thiên tượng & Mây', nameVi: 'Làn sương ngọc uốn quanh chân đá', descriptionVi: 'Làn mây sương xanh ngọc ôm nhẹ quanh hòn đá rêu.' },

  { id: 's_44_white_crane_soaring', indexInRealm: 44, realm: 'sky', groupLabelVi: 'Linh điểu & Pháp bảo', nameVi: 'Bạch Hạc sải cánh 9 tầng lông mực', descriptionVi: 'Chim hạc đầu đỏ tung cánh rộng trên bầu trời Khuê Văn Đài.' },
  { id: 's_45_resting_young_crane', indexInRealm: 45, realm: 'sky', groupLabelVi: 'Linh điểu & Pháp bảo', nameVi: 'Chim Hạc con đứng nghỉ trên bãi rêu', descriptionVi: 'Chú hạc non xếp cánh ngoan ngoãn nghỉ chân trên mô đá rêu.' },
  { id: 's_46_ink_swallow_trio', indexInRealm: 46, realm: 'sky', groupLabelVi: 'Linh điểu & Pháp bảo', nameVi: 'Đàn 3 chim én mực bay lượn', descriptionVi: 'Ba cánh én mực nhỏ chao liệng báo tin mùa xuân rạng rỡ.', animated: true },
  { id: 's_47_jade_rabbit_scroll', indexInRealm: 47, realm: 'sky', groupLabelVi: 'Linh điểu & Pháp bảo', nameVi: 'Thỏ Ngọc ôm cuộn thư nhỏ', descriptionVi: 'Bé Thỏ Ngọc trắng hồng ôm cuộn sách nhỏ giúp bạn tìm bộ thủ.' },
  { id: 's_48_armillary_sphere_cloud', indexInRealm: 48, realm: 'sky', groupLabelVi: 'Linh điểu & Pháp bảo', nameVi: 'Hỗn Thiên Nghi đồng cổ trên mây', descriptionVi: 'Quả cầu thiên văn đồng cổ nâng trên áng mây lành xoay đều.' },
  { id: 's_49_jade_gourd_tassel', indexInRealm: 49, realm: 'sky', groupLabelVi: 'Linh điểu & Pháp bảo', nameVi: 'Hồ lô ngọc bích buộc dây tua đỏ', descriptionVi: 'Bình hồ lô ngọc trong suốt thắt nút dây lụa đỏ may mắn.' },
  { id: 's_50_landscape_folding_fan', indexInRealm: 50, realm: 'sky', groupLabelVi: 'Linh điểu & Pháp bảo', nameVi: 'Quạt xếp giấy vẽ non nước ngọc', descriptionVi: 'Chiếc quạt nan mở xòe họa bức tranh núi non xanh thanh lịch.' },
];

assertZeroDragonCompliance(REALM_WORLD_ARTIFACTS_150, 'REALM_WORLD_ARTIFACTS_150');

export const WORLD_ARTIFACT_BY_ID: Record<string, WorldArtifactMeta> = Object.fromEntries(
  REALM_WORLD_ARTIFACTS_150.map((m) => [m.id, m])
);

function pushPart(
  list: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  hex: string,
  opts?: {
    pos?: [number, number, number];
    rot?: [number, number, number];
    scale?: [number, number, number];
    jitter?: number;
  }
): void {
  const g = geo.clone();
  if (opts?.scale) g.scale(opts.scale[0], opts.scale[1], opts.scale[2]);
  if (opts?.rot) {
    if (opts.rot[0]) g.rotateX(opts.rot[0]);
    if (opts.rot[1]) g.rotateY(opts.rot[1]);
    if (opts.rot[2]) g.rotateZ(opts.rot[2]);
  }
  if (opts?.pos) g.translate(opts.pos[0], opts.pos[1], opts.pos[2]);
  list.push(paintGeometry(g, hex, opts?.jitter ?? 0.025));
  g.dispose();
}

function addFlowerPetals(
  list: THREE.BufferGeometry[],
  count: number,
  ringRadius: number,
  y: number,
  petalLen: number,
  petalW: number,
  tiltX: number,
  hex: string
): void {
  const p = buildCuppedPetalGeometry(petalLen, petalW, petalLen * 0.2);
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    pushPart(list, p, hex, {
      pos: [Math.cos(a) * ringRadius, y, Math.sin(a) * ringRadius],
      rot: [tiltX, a, 0],
    });
  }
  p.dispose();
}

function addCanopyTree(
  bk: ArtifactBuckets,
  trunkHex: string,
  leafColors: string[],
  scale = 1,
  fruitsHex?: string
): void {
  pushPart(bk.matte, new THREE.CylinderGeometry(0.055 * scale, 0.095 * scale, 0.56 * scale, 8), trunkHex, {
    pos: [0, 0.28 * scale, 0],
  });
  pushPart(bk.matte, new THREE.CylinderGeometry(0.03 * scale, 0.048 * scale, 0.28 * scale, 6), trunkHex, {
    pos: [-0.12 * scale, 0.48 * scale, 0],
    rot: [0, 0, 0.65],
  });
  pushPart(bk.matte, new THREE.CylinderGeometry(0.03 * scale, 0.048 * scale, 0.28 * scale, 6), trunkHex, {
    pos: [0.12 * scale, 0.46 * scale, 0.04 * scale],
    rot: [0, 0, -0.6],
  });
  const blobs: [number, number, number, number][] = [
    [0, 0.68, 0, 0.28],
    [-0.18, 0.58, 0.06, 0.19],
    [0.18, 0.57, -0.05, 0.19],
    [0, 0.82, 0.03, 0.21],
  ];
  blobs.forEach(([bx, by, bz, r], i) => {
    pushPart(bk.foliage, new THREE.SphereGeometry(r * scale, 10, 8), leafColors[i % leafColors.length], {
      pos: [bx * scale, by * scale, bz * scale],
      scale: [1.18, 0.72, 1.12],
    });
  });
  if (fruitsHex) {
    for (const [fx, fy, fz] of [
      [-0.18, 0.54, 0.16],
      [0.14, 0.62, 0.15],
      [-0.04, 0.72, -0.18],
      [0.2, 0.55, -0.12],
      [0.02, 0.58, 0.22],
    ]) {
      pushPart(bk.glossy, new THREE.SphereGeometry(0.038 * scale, 8, 6), fruitsHex, {
        pos: [fx * scale, fy * scale, fz * scale],
      });
    }
  }
}

/**
 * Dựng bộ phận 3D cho MỖI VẬT PHẨM trong 150 vật phẩm 3 cõi.
 */
export function buildWorldArtifactBuckets(id: string): ArtifactBuckets {
  const bk: ArtifactBuckets = { matte: [], glossy: [], foliage: [], emissive: [] };

  switch (id) {
    // ===================== THỦY GIỚI (1–50) =====================
    case 'w_01_lotus_leaf_mature': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.32, 0.28, 0.03, 14), '#43A42B', { pos: [0, 0.02, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.032, 8, 6), '#E0F2FE', { pos: [0.06, 0.045, 0.05] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.022, 8, 6), '#E0F2FE', { pos: [-0.09, 0.04, -0.04] });
      break;
    }
    case 'w_02_lotus_leaf_funnel': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.02, 0.024, 0.26, 7), '#3F8F29', { pos: [0, 0.13, 0], rot: [0, 0, -0.15] });
      pushPart(bk.foliage, new THREE.ConeGeometry(0.22, 0.14, 12, 1, true), '#65C438', { pos: [0.02, 0.27, 0], rot: [Math.PI, 0, -0.2] });
      break;
    }
    case 'w_03_lotus_leaf_notch': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.28, 0.26, 0.028, 12, 1, false, 0.25, Math.PI * 1.82), '#4EB632', { pos: [0, 0.02, 0] });
      break;
    }
    case 'w_04_waterlily_heart_leaf': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.26, 0.25, 0.026, 12, 1, false, 0.3, Math.PI * 1.8), '#5FA836', { pos: [0, 0.02, 0], scale: [1.05, 1, 1.15] });
      pushPart(bk.matte, new THREE.TorusGeometry(0.25, 0.018, 6, 16, Math.PI * 1.75), '#713F3A', { pos: [0, 0.022, 0], rot: [Math.PI / 2, 0, 0.3], scale: [1.05, 1.15, 1] });
      break;
    }
    case 'w_05_duckweed_mat': {
      for (let i = 0; i < 14; i += 1) {
        const a = i * 1.7;
        const r = 0.06 + (i % 5) * 0.045;
        pushPart(bk.foliage, new THREE.CylinderGeometry(0.042, 0.042, 0.012, 7), i % 2 ? '#84CC16' : '#4ADE80', {
          pos: [Math.cos(a) * r, 0.01, Math.sin(a) * r],
        });
      }
      break;
    }
    case 'w_06_water_hyacinth': {
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        pushPart(bk.foliage, new THREE.SphereGeometry(0.085, 8, 6), '#4D9E32', { pos: [Math.cos(a) * 0.14, 0.07, Math.sin(a) * 0.14], scale: [1.2, 0.7, 0.9] });
      }
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.016, 0.02, 0.22, 6), '#65A30D', { pos: [0, 0.14, 0] });
      for (const fy of [0.22, 0.28, 0.33]) {
        pushPart(bk.glossy, new THREE.SphereGeometry(0.045, 8, 6), '#A855F7', { pos: [0, fy, 0] });
      }
      break;
    }
    case 'w_07_reed_plumes': {
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        const x = Math.cos(a) * 0.07;
        const z = Math.sin(a) * 0.07;
        pushPart(bk.foliage, new THREE.CylinderGeometry(0.012, 0.018, 0.42, 6), '#65A30D', { pos: [x, 0.21, z], rot: [z * 1.5, 0, -x * 1.5] });
        pushPart(bk.matte, new THREE.ConeGeometry(0.036, 0.16, 7), '#F8FAFC', { pos: [x * 1.4, 0.45, z * 1.4], rot: [z * 1.5, 0, -x * 1.5] });
      }
      break;
    }
    case 'w_08_cattail_reeds': {
      for (const [cx, cz, h] of [
        [-0.07, 0.02, 0.42],
        [0.06, -0.03, 0.48],
        [0, 0.07, 0.36],
      ]) {
        pushPart(bk.foliage, new THREE.CylinderGeometry(0.012, 0.016, h, 6), '#4D7C0F', { pos: [cx, h * 0.5, cz] });
        pushPart(bk.matte, new THREE.CylinderGeometry(0.028, 0.028, 0.12, 8), '#78350F', { pos: [cx, h - 0.05, cz] });
      }
      break;
    }
    case 'w_09_bank_bamboo': {
      for (const [bx, bz, h] of [
        [-0.08, -0.04, 0.65],
        [0.07, 0.03, 0.78],
        [0, -0.06, 0.54],
      ]) {
        pushPart(bk.foliage, new THREE.CylinderGeometry(0.026, 0.032, h, 7), '#4B8E2E', { pos: [bx, h * 0.5, bz] });
        pushPart(bk.foliage, new THREE.ConeGeometry(0.04, 0.16, 4), '#84CC16', { pos: [bx + 0.06, h * 0.78, bz], rot: [0, 0, -0.95], scale: [0.35, 1, 0.8] });
      }
      break;
    }
    case 'w_10_hornwort_cluster': {
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        pushPart(bk.foliage, new THREE.ConeGeometry(0.055, 0.32, 6), '#10B981', {
          pos: [Math.cos(a) * 0.08, 0.16, Math.sin(a) * 0.08],
          rot: [Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28],
        });
      }
      break;
    }
    case 'w_11_lotus_bud_pink': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.016, 0.022, 0.14, 6), '#3F8F29', { pos: [0, 0.07, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.095, 10, 8), '#F472B6', { pos: [0, 0.21, 0], scale: [0.85, 1.38, 0.85] });
      break;
    }
    case 'w_12_lotus_half_bloom': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.24, 0.22, 0.025, 10), '#43A42B', { pos: [0, 0.015, 0] });
      addFlowerPetals(bk.glossy, 8, 0.06, 0.07, 0.16, 0.08, -0.55, '#FB7185');
      pushPart(bk.emissive, new THREE.SphereGeometry(0.05, 8, 6), '#FACC15', { pos: [0, 0.09, 0] });
      break;
    }
    case 'w_13_lotus_full_bloom': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.28, 0.25, 0.025, 12), '#3D9C35', { pos: [0, 0.015, 0] });
      addFlowerPetals(bk.glossy, 8, 0.08, 0.06, 0.19, 0.09, -0.88, '#F472B6');
      addFlowerPetals(bk.glossy, 6, 0.05, 0.085, 0.15, 0.075, -0.52, '#FDA4AF');
      pushPart(bk.emissive, new THREE.CylinderGeometry(0.06, 0.035, 0.045, 10), '#FACC15', { pos: [0, 0.09, 0] });
      break;
    }
    case 'w_14_lotus_seed_pod': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.02, 0.025, 0.18, 7), '#4D7C0F', { pos: [0, 0.09, 0] });
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.14, 0.04, 0.12, 12), '#65A30D', { pos: [0, 0.22, 0] });
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        pushPart(bk.emissive, new THREE.SphereGeometry(0.022, 6, 6), '#FDE047', { pos: [Math.cos(a) * 0.07, 0.28, Math.sin(a) * 0.07] });
      }
      break;
    }
    case 'w_15_white_lotus': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.25, 0.23, 0.025, 10), '#2E7D32', { pos: [0, 0.015, 0] });
      addFlowerPetals(bk.glossy, 8, 0.07, 0.06, 0.17, 0.08, -0.82, '#FFFDF9');
      pushPart(bk.emissive, new THREE.SphereGeometry(0.05, 8, 6), '#FDE047', { pos: [0, 0.08, 0] });
      break;
    }
    case 'w_16_purple_night_lily': {
      addFlowerPetals(bk.glossy, 10, 0.06, 0.05, 0.18, 0.055, -0.92, '#9333EA');
      pushPart(bk.emissive, new THREE.SphereGeometry(0.05, 8, 6), '#FACC15', { pos: [0, 0.08, 0] });
      break;
    }
    case 'w_17_sunny_yellow_lily': {
      addFlowerPetals(bk.glossy, 10, 0.06, 0.05, 0.17, 0.06, -0.88, '#FACC15');
      pushPart(bk.emissive, new THREE.SphereGeometry(0.05, 8, 6), '#F59E0B', { pos: [0, 0.08, 0] });
      break;
    }
    case 'w_18_drifting_petals': {
      const p = buildCuppedPetalGeometry(0.11, 0.065, 0.02);
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        pushPart(bk.glossy, p, '#F9A8D4', { pos: [Math.cos(a) * 0.14, 0.02, Math.sin(a) * 0.14], rot: [-Math.PI / 2 + 0.1, a + 0.4, 0] });
      }
      p.dispose();
      break;
    }
    case 'w_19_koi_kohaku': {
      pushPart(bk.glossy, new THREE.SphereGeometry(0.095, 10, 8), '#FFFFFF', { pos: [0, 0.07, 0], scale: [1.85, 0.72, 0.85] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.075, 8, 6), '#EF4444', { pos: [0.06, 0.09, 0.01], scale: [1.1, 0.65, 0.78] });
      pushPart(bk.glossy, new THREE.ConeGeometry(0.065, 0.13, 5), '#F97316', { pos: [-0.2, 0.07, 0], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.35] });
      break;
    }
    case 'w_20_koi_yamabuki': {
      pushPart(bk.glossy, new THREE.SphereGeometry(0.095, 10, 8), '#FACC15', { pos: [0, 0.07, 0], scale: [1.85, 0.72, 0.85] });
      pushPart(bk.glossy, new THREE.ConeGeometry(0.065, 0.13, 5), '#EAB308', { pos: [-0.2, 0.07, 0], rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.35] });
      break;
    }
    case 'w_21_minnow_trio': {
      for (const [mx, mz] of [
        [0, 0],
        [-0.12, 0.1],
        [-0.1, -0.11],
      ]) {
        pushPart(bk.glossy, new THREE.SphereGeometry(0.036, 8, 6), '#CBD5E1', { pos: [mx, 0.04, mz], scale: [1.8, 0.65, 0.7] });
      }
      break;
    }
    case 'w_22_pond_turtle': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.2, 10, 8), '#78716C', { pos: [0, 0.04, 0], scale: [1.2, 0.4, 1.0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.11, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), '#3F6212', { pos: [0, 0.08, 0], scale: [1.15, 0.85, 0.95] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.042, 8, 6), '#65A30D', { pos: [0.13, 0.11, 0] });
      break;
    }
    case 'w_23_snail_crab_pebble': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.11, 8, 6), '#A8A29E', { pos: [0.02, 0.05, -0.08], scale: [1.2, 0.6, 1.0] });
      pushPart(bk.glossy, new THREE.TorusGeometry(0.055, 0.028, 8, 12), '#B45309', { pos: [-0.08, 0.06, 0.06], rot: [0.3, 0.5, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.065, 8, 6), '#EA580C', { pos: [0.1, 0.045, 0.06], scale: [1.15, 0.55, 0.95] });
      break;
    }
    case 'w_24_frog_on_pad': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.24, 0.22, 0.025, 12), '#4ADE80', { pos: [0, 0.015, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.085, 10, 8), '#65A30D', { pos: [0, 0.09, 0], scale: [1.0, 0.85, 1.2] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.026, 8, 6), '#FEF08A', { pos: [-0.04, 0.15, 0.06] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.026, 8, 6), '#FEF08A', { pos: [0.04, 0.15, 0.06] });
      break;
    }
    case 'w_25_dragonfly_reed': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.012, 0.016, 0.34, 6), '#65A30D', { pos: [0, 0.17, 0] });
      pushPart(bk.glossy, new THREE.CylinderGeometry(0.014, 0.01, 0.18, 6), '#0EA5E9', { pos: [0, 0.35, 0], rot: [Math.PI / 2, 0, 0] });
      for (const sx of [-0.08, 0.08]) {
        pushPart(bk.glossy, new THREE.BoxGeometry(0.14, 0.008, 0.04), '#E0F2FE', { pos: [sx, 0.36, 0.02], rot: [0, sx > 0 ? -0.25 : 0.25, 0] });
      }
      break;
    }
    case 'w_26_pond_duck': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.11, 10, 8), '#A8A29E', { pos: [0, 0.06, 0], scale: [1.25, 0.78, 0.9] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.068, 10, 8), '#15803D', { pos: [0.09, 0.15, 0] });
      pushPart(bk.matte, new THREE.ConeGeometry(0.026, 0.06, 6), '#F59E0B', { pos: [0.16, 0.14, 0], rot: [0, 0, -Math.PI / 2] });
      break;
    }
    case 'w_27_stilt_house_pavilion': {
      for (const [px, pz] of [[-0.16, -0.14], [0.16, -0.14], [-0.16, 0.14], [0.16, 0.14]]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.022, 0.024, 0.18, 6), '#78350F', { pos: [px, 0.09, pz] });
      }
      pushPart(bk.matte, new THREE.BoxGeometry(0.42, 0.03, 0.36), '#B45309', { pos: [0, 0.18, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.28, 0.18, 0.24), '#9E5A2B', { pos: [0, 0.28, -0.02] });
      pushPart(bk.glossy, new THREE.ConeGeometry(0.28, 0.16, 4), '#489F8B', { pos: [0, 0.45, -0.02], rot: [0, Math.PI / 4, 0] });
      break;
    }
    case 'w_28_wooden_pier': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.42, 0.036, 0.26), '#B45309', { pos: [0, 0.16, 0] });
      for (const [px, pz] of [[-0.17, -0.1], [0.17, -0.1], [-0.17, 0.1], [0.17, 0.1]]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.028, 0.028, 0.24, 7), '#78350F', { pos: [px, 0.12, pz] });
      }
      break;
    }
    case 'w_29_mooring_bollard': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.075, 0.085, 0.28, 10), '#92400E', { pos: [0, 0.14, 0] });
      for (const ry of [0.11, 0.15, 0.19]) {
        pushPart(bk.matte, new THREE.TorusGeometry(0.082, 0.018, 6, 14), '#D6B88E', { pos: [0, ry, 0], rot: [Math.PI / 2, 0, 0] });
      }
      break;
    }
    case 'w_30_moored_skiff': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.14, 10, 8), '#9E5A2B', { pos: [0, 0.06, 0], scale: [2.1, 0.48, 0.78] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.08, 0.02, 0.16), '#D97706', { pos: [0, 0.09, 0] });
      break;
    }
    case 'w_31_bamboo_footbridge': {
      for (let i = 0; i < 7; i += 1) {
        const t = i / 6 - 0.5;
        pushPart(bk.matte, new THREE.CylinderGeometry(0.022, 0.022, 0.24, 6), '#D9B45A', { pos: [t * 0.44, 0.08 + Math.cos(t * 2.4) * 0.06, 0], rot: [Math.PI / 2, 0, 0] });
      }
      break;
    }
    case 'w_32_heart_lamp_tower': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.16, 0.19, 0.08, 8), '#D6D3D1', { pos: [0, 0.04, 0] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.08, 0.1, 0.16, 8), '#BEB49E', { pos: [0, 0.16, 0] });
      pushPart(bk.emissive, new THREE.BoxGeometry(0.12, 0.1, 0.12), '#FEF08A', { pos: [0, 0.28, 0] });
      pushPart(bk.matte, new THREE.ConeGeometry(0.18, 0.11, 6), '#BEB49E', { pos: [0, 0.39, 0] });
      break;
    }
    case 'w_33_moss_stone_lantern': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.055, 0.08, 0.22, 6), '#78716C', { pos: [0, 0.11, 0] });
      pushPart(bk.foliage, new THREE.SphereGeometry(0.075, 8, 6), '#4D7C0F', { pos: [0, 0.05, 0], scale: [1.2, 0.6, 1.2] });
      pushPart(bk.emissive, new THREE.BoxGeometry(0.08, 0.07, 0.08), '#FDE047', { pos: [0, 0.25, 0] });
      pushPart(bk.matte, new THREE.ConeGeometry(0.12, 0.08, 4), '#A8A29E', { pos: [0, 0.32, 0], rot: [0, Math.PI / 4, 0] });
      break;
    }
    case 'w_34_jetty_arch_gate': {
      for (const sx of [-0.14, 0.14]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.045, 0.36, 0.045), '#9E5A2B', { pos: [sx, 0.18, 0] });
      }
      pushPart(bk.glossy, new THREE.BoxGeometry(0.42, 0.06, 0.16), '#489F8B', { pos: [0, 0.38, 0] });
      break;
    }
    case 'w_35_woven_fish_trap': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.11, 0.11, 0.32, 10), '#D9B45A', { pos: [0, 0.11, 0], rot: [0, 0, Math.PI / 2] });
      pushPart(bk.matte, new THREE.TorusGeometry(0.11, 0.015, 6, 12), '#92400E', { pos: [-0.08, 0.11, 0], rot: [0, Math.PI / 2, 0] });
      pushPart(bk.matte, new THREE.TorusGeometry(0.11, 0.015, 6, 12), '#92400E', { pos: [0.08, 0.11, 0], rot: [0, Math.PI / 2, 0] });
      break;
    }
    case 'w_36_conical_fish_scoop': {
      pushPart(bk.matte, new THREE.ConeGeometry(0.17, 0.3, 10, 1, true), '#C89E4C', { pos: [0, 0.15, 0] });
      pushPart(bk.matte, new THREE.TorusGeometry(0.06, 0.016, 6, 10), '#78350F', { pos: [0, 0.28, 0], rot: [Math.PI / 2, 0, 0] });
      break;
    }
    case 'w_37_lotus_wicker_basket': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.19, 0.13, 0.08, 12), '#D9B45A', { pos: [0, 0.04, 0] });
      for (const [bx, bz] of [[-0.05, 0], [0.04, 0.04], [0.02, -0.05]]) {
        pushPart(bk.glossy, new THREE.SphereGeometry(0.042, 8, 6), '#F472B6', { pos: [bx, 0.095, bz] });
      }
      break;
    }
    case 'w_38_jade_rain_jar': {
      pushPart(bk.glossy, new THREE.SphereGeometry(0.14, 12, 10), '#6EE7B7', { pos: [0, 0.13, 0], scale: [1, 1.15, 1] });
      pushPart(bk.glossy, new THREE.TorusGeometry(0.075, 0.02, 6, 12), '#34D399', { pos: [0, 0.26, 0], rot: [Math.PI / 2, 0, 0] });
      break;
    }
    case 'w_39_bamboo_punt_pole': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.018, 0.022, 0.65, 7), '#D9B45A', { pos: [0, 0.04, 0], rot: [0, 0.4, Math.PI / 2 - 0.08] });
      break;
    }
    case 'w_40_wooden_paddle': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.016, 0.016, 0.38, 6), '#9E5A2B', { pos: [0.08, 0.03, 0], rot: [0, 0, Math.PI / 2] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.2, 0.016, 0.09), '#B45309', { pos: [-0.15, 0.03, 0] });
      break;
    }
    case 'w_41_conical_hat_stool': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.18, 0.03, 0.18), '#9E5A2B', { pos: [0, 0.14, 0] });
      for (const [sx, sz] of [[-0.07, -0.07], [0.07, -0.07], [-0.07, 0.07], [0.07, 0.07]]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.016, 0.016, 0.14, 6), '#78350F', { pos: [sx, 0.07, sz] });
      }
      pushPart(bk.matte, new THREE.ConeGeometry(0.16, 0.1, 12), '#E2C07D', { pos: [0, 0.21, 0] });
      break;
    }
    case 'w_42_wooden_wash_tub': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.16, 0.13, 0.15, 12), '#B45309', { pos: [0, 0.075, 0] });
      pushPart(bk.glossy, new THREE.TorusGeometry(0.15, 0.012, 6, 14), '#D97706', { pos: [0, 0.11, 0], rot: [Math.PI / 2, 0, 0] });
      pushPart(bk.glossy, new THREE.CylinderGeometry(0.14, 0.14, 0.02, 10), '#7DD3FC', { pos: [0, 0.14, 0] });
      break;
    }
    case 'w_43_pink_lotus_lantern': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.12, 0.11, 0.03, 10), '#78350F', { pos: [0, 0.015, 0] });
      addFlowerPetals(bk.emissive, 8, 0.04, 0.05, 0.14, 0.075, -0.68, '#FBCFE8');
      pushPart(bk.emissive, new THREE.SphereGeometry(0.045, 8, 6), '#FEF08A', { pos: [0, 0.07, 0] });
      break;
    }
    case 'w_44_square_wood_lantern': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.22, 0.03, 0.22), '#78350F', { pos: [0, 0.015, 0] });
      pushPart(bk.emissive, new THREE.BoxGeometry(0.14, 0.18, 0.14), '#FEF3C7', { pos: [0, 0.12, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.17, 0.025, 0.17), '#78350F', { pos: [0, 0.22, 0] });
      break;
    }
    case 'w_45_oval_hanging_lantern': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.016, 0.02, 0.36, 6), '#78350F', { pos: [-0.08, 0.18, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.16, 0.022, 0.022), '#78350F', { pos: [0, 0.35, 0] });
      pushPart(bk.emissive, new THREE.SphereGeometry(0.075, 10, 8), '#FDE047', { pos: [0.06, 0.24, 0], scale: [0.85, 1.35, 0.85] });
      break;
    }
    case 'w_46_two_tone_moss_rock': {
      pushPart(bk.matte, new THREE.DodecahedronGeometry(0.18, 0), '#78716C', { pos: [0, 0.07, 0], scale: [1.3, 0.72, 1.05] });
      pushPart(bk.foliage, new THREE.SphereGeometry(0.14, 9, 7), '#4D7C0F', { pos: [0.02, 0.12, 0], scale: [1.15, 0.55, 0.95] });
      break;
    }
    case 'w_47_zen_pebble_stack': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.15, 10, 8), '#78716C', { pos: [0, 0.05, 0], scale: [1.15, 0.45, 1.0] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.11, 10, 8), '#A8A29E', { pos: [0, 0.12, 0], scale: [1.1, 0.45, 0.95] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.075, 10, 8), '#D6D3D1', { pos: [0, 0.18, 0], scale: [1.1, 0.45, 0.95] });
      break;
    }
    case 'w_48_white_sandbar_pebbles': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.24, 0.26, 0.025, 12), '#F5E6C8', { pos: [0, 0.012, 0] });
      for (const [px, pz, r] of [[-0.08, 0.04, 0.06], [0.07, -0.03, 0.075], [0.04, 0.09, 0.045]]) {
        pushPart(bk.matte, new THREE.SphereGeometry(r, 8, 6), '#F8FAFC', { pos: [px, 0.04, pz], scale: [1.2, 0.55, 1.0] });
      }
      break;
    }
    case 'w_49_shells_sand_star': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.075, 8, 6), '#FBCFE8', { pos: [-0.08, 0.03, 0.04], scale: [1.15, 0.45, 1.0] });
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        pushPart(bk.matte, new THREE.ConeGeometry(0.028, 0.1, 5), '#FDBA74', { pos: [0.08 + Math.cos(a) * 0.04, 0.02, -0.02 + Math.sin(a) * 0.04], rot: [Math.PI / 2, a, 0] });
      }
      break;
    }
    case 'w_50_potted_mini_lotus': {
      pushPart(bk.glossy, new THREE.CylinderGeometry(0.14, 0.11, 0.13, 10), '#6D4732', { pos: [0, 0.065, 0] });
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.07, 0.07, 0.02, 8), '#4ADE80', { pos: [-0.04, 0.17, 0.02] });
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.06, 0.06, 0.02, 8), '#65C438', { pos: [0.05, 0.21, -0.02] });
      break;
    }

    // ===================== LỤC GIỚI (1–50) =====================
    case 'l_01_ginkgo_tree':
      addCanopyTree(bk, '#78350F', ['#FACC15', '#FDE047', '#F59E0B', '#FACC15'], 1);
      break;
    case 'l_02_autumn_maple_tree':
      addCanopyTree(bk, '#6A3D1F', ['#EA580C', '#EF4444', '#F97316', '#DC2626'], 1);
      break;
    case 'l_03_persimmon_tree':
      addCanopyTree(bk, '#78350F', ['#65A30D', '#84CC16', '#4D7C0F', '#65A30D'], 1, '#F97316');
      break;
    case 'l_04_rock_pine_tree':
      pushPart(bk.matte, new THREE.DodecahedronGeometry(0.18, 0), '#78716C', { pos: [0, 0.06, 0], scale: [1.3, 0.55, 1.1] });
      addCanopyTree(bk, '#5C3A21', ['#15803D', '#22C55E', '#166534', '#16A34A'], 0.85);
      break;
    case 'l_05_tall_bamboo_clump':
      for (const [bx, bz, h] of [[-0.08, 0.02, 0.68], [0.07, -0.02, 0.76], [0, 0.07, 0.58]]) {
        pushPart(bk.foliage, new THREE.CylinderGeometry(0.024, 0.03, h, 7), '#4B8E2E', { pos: [bx, h * 0.5, bz] });
        pushPart(bk.foliage, new THREE.ConeGeometry(0.04, 0.16, 4), '#84CC16', { pos: [bx + 0.05, h * 0.8, bz], rot: [0, 0, -0.95], scale: [0.35, 1, 0.8] });
      }
      break;
    case 'l_06_chrysanthemum_bush': {
      pushPart(bk.foliage, new THREE.SphereGeometry(0.16, 10, 8), '#4D7C0F', { pos: [0, 0.08, 0], scale: [1.25, 0.65, 1.15] });
      for (const [fx, fy, fz] of [[-0.08, 0.15, 0.06], [0.08, 0.14, 0.05], [0, 0.18, -0.04], [0, 0.15, 0.1]]) {
        pushPart(bk.emissive, new THREE.SphereGeometry(0.052, 8, 6), '#FBBF24', { pos: [fx, fy, fz] });
      }
      break;
    }
    case 'l_07_hydrangea_clump': {
      pushPart(bk.foliage, new THREE.SphereGeometry(0.17, 10, 8), '#3F8F29', { pos: [0, 0.08, 0], scale: [1.2, 0.65, 1.1] });
      for (const [fx, fy, fz, col] of [[-0.08, 0.16, 0.05, '#FBCFE8'], [0.08, 0.15, 0.04, '#BAE6FD'], [0, 0.19, -0.05, '#F9A8D4']] as const) {
        pushPart(bk.glossy, new THREE.SphereGeometry(0.065, 8, 6), col, { pos: [fx, fy, fz] });
      }
      break;
    }
    case 'l_08_creek_ferns': {
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        pushPart(bk.foliage, new THREE.ConeGeometry(0.055, 0.26, 4), '#22C55E', {
          pos: [Math.cos(a) * 0.1, 0.1, Math.sin(a) * 0.1],
          rot: [Math.sin(a) * 0.85, 0, -Math.cos(a) * 0.85],
          scale: [0.45, 1, 0.9],
        });
      }
      break;
    }
    case 'l_09_golden_slope_grass': {
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        pushPart(bk.foliage, new THREE.ConeGeometry(0.032, 0.34, 5), '#EAB308', {
          pos: [Math.cos(a) * 0.06, 0.16, Math.sin(a) * 0.06],
          rot: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3],
        });
      }
      break;
    }
    case 'l_10_stump_mushrooms': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.12, 0.16, 0.18, 9), '#78350F', { pos: [0, 0.09, 0] });
      for (const [mx, my, mz, sc] of [[-0.12, 0.09, 0.06, 1], [0.12, 0.07, 0.04, 0.8], [-0.04, 0.12, -0.11, 0.75]]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.018 * sc, 0.022 * sc, 0.07 * sc, 6), '#F5E8CE', { pos: [mx, my, mz] });
        pushPart(bk.glossy, new THREE.SphereGeometry(0.055 * sc, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), '#C2410C', { pos: [mx, my + 0.035 * sc, mz] });
      }
      break;
    }
    case 'l_11_golden_rice_clump': {
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        pushPart(bk.foliage, new THREE.CylinderGeometry(0.012, 0.02, 0.34, 5), '#F59E0B', { pos: [Math.cos(a) * 0.04, 0.17, Math.sin(a) * 0.04], rot: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25] });
        pushPart(bk.foliage, new THREE.SphereGeometry(0.038, 7, 6), '#FACC15', { pos: [Math.cos(a) * 0.09, 0.32, Math.sin(a) * 0.09], scale: [0.65, 1.7, 0.65] });
      }
      break;
    }
    case 'l_12_green_seedling_bed': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.32, 0.04, 0.32), '#78350F', { pos: [0, 0.02, 0] });
      for (const sx of [-0.09, 0, 0.09]) {
        for (const sz of [-0.09, 0, 0.09]) {
          pushPart(bk.foliage, new THREE.ConeGeometry(0.035, 0.14, 5), '#22C55E', { pos: [sx, 0.1, sz] });
        }
      }
      break;
    }
    case 'l_13_tied_straw_sheaf': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.09, 0.13, 0.34, 10), '#F5B82E', { pos: [0, 0.17, 0] });
      pushPart(bk.matte, new THREE.TorusGeometry(0.095, 0.016, 6, 12), '#92400E', { pos: [0, 0.16, 0], rot: [Math.PI / 2, 0, 0] });
      break;
    }
    case 'l_14_mushroom_haystack': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.16, 0.14, 0.14, 10), '#EAB308', { pos: [0, 0.07, 0] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.22, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), '#F5B82E', { pos: [0, 0.13, 0] });
      break;
    }
    case 'l_15_straw_scarecrow': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.018, 0.02, 0.44, 6), '#78350F', { pos: [0, 0.22, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.3, 0.025, 0.025), '#78350F', { pos: [0, 0.28, 0] });
      pushPart(bk.matte, new THREE.ConeGeometry(0.1, 0.18, 8), '#EAB308', { pos: [0, 0.24, 0] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.065, 8, 6), '#F5E8CE', { pos: [0, 0.37, 0] });
      pushPart(bk.matte, new THREE.ConeGeometry(0.14, 0.075, 10), '#D9B45A', { pos: [0, 0.43, 0] });
      break;
    }
    case 'l_16_bamboo_shoulder_pole': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.016, 0.016, 0.56, 7), '#D9B45A', { pos: [0, 0.24, 0], rot: [0, 0, Math.PI / 2] });
      for (const sx of [-0.22, 0.22]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.09, 0.065, 0.08, 9), '#C89E4C', { pos: [sx, 0.06, 0] });
        pushPart(bk.matte, new THREE.SphereGeometry(0.075, 8, 6), '#FACC15', { pos: [sx, 0.1, 0], scale: [1, 0.45, 1] });
      }
      break;
    }
    case 'l_17_pumpkin_patch': {
      for (const [px, pz, r] of [[-0.08, 0.02, 0.095], [0.09, -0.03, 0.08], [0.02, 0.1, 0.07]]) {
        pushPart(bk.matte, new THREE.SphereGeometry(r, 9, 7), '#F97316', { pos: [px, r * 0.8, pz], scale: [1.15, 0.85, 1.15] });
        pushPart(bk.foliage, new THREE.CylinderGeometry(0.012, 0.014, 0.04, 5), '#3F6212', { pos: [px, r * 1.6, pz] });
      }
      break;
    }
    case 'l_18_cabbage_row': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.38, 0.04, 0.26), '#6D4732', { pos: [0, 0.02, 0] });
      for (const cx of [-0.11, 0, 0.11]) {
        for (const cz of [-0.06, 0.06]) {
          pushPart(bk.foliage, new THREE.SphereGeometry(0.048, 8, 6), '#4ADE80', { pos: [cx, 0.07, cz] });
        }
      }
      break;
    }
    case 'l_19_bamboo_aqueduct': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.055, 0.055, 0.54, 8, 1, false, 0, Math.PI), '#84CC16', { pos: [0, 0.18, 0], rot: [0, 0, Math.PI / 2 - 0.12] });
      for (const sx of [-0.16, 0.16]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.016, 0.018, 0.2, 6), '#78350F', { pos: [sx, 0.09, 0.05], rot: [0.35, 0, 0] });
        pushPart(bk.matte, new THREE.CylinderGeometry(0.016, 0.018, 0.2, 6), '#78350F', { pos: [sx, 0.09, -0.05], rot: [-0.35, 0, 0] });
      }
      break;
    }
    case 'l_20_kitchen_cottage_mini': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.32, 0.2, 0.26), '#F5E6C8', { pos: [0, 0.1, 0] });
      pushPart(bk.matte, new THREE.ConeGeometry(0.28, 0.16, 4), '#C26D4A', { pos: [0, 0.28, 0], rot: [0, Math.PI / 4, 0] });
      break;
    }
    case 'l_21_timber_arch_bridge': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.48, 0.036, 0.24), '#B45309', { pos: [0, 0.1, 0] });
      for (const sz of [-0.1, 0.1]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.46, 0.025, 0.025), '#78350F', { pos: [0, 0.18, sz] });
      }
      break;
    }
    case 'l_22_bamboo_waterwheel': {
      pushPart(bk.matte, new THREE.TorusGeometry(0.18, 0.02, 7, 16), '#D9B45A', { pos: [0, 0.22, 0] });
      for (let i = 0; i < 6; i += 1) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5), '#B45309', { pos: [0, 0.22, 0], rot: [0, 0, (i / 6) * Math.PI] });
      }
      pushPart(bk.matte, new THREE.CylinderGeometry(0.022, 0.025, 0.24, 6), '#78350F', { pos: [0, 0.12, -0.08] });
      break;
    }
    case 'l_23_stone_village_well': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.16, 0.18, 0.14, 12), '#94A3B8', { pos: [0, 0.07, 0] });
      pushPart(bk.glossy, new THREE.CylinderGeometry(0.12, 0.12, 0.02, 10), '#38BDF8', { pos: [0, 0.135, 0] });
      for (const sx of [-0.14, 0.14]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.03, 0.26, 0.03), '#78350F', { pos: [sx, 0.22, 0] });
      }
      pushPart(bk.matte, new THREE.ConeGeometry(0.24, 0.14, 4), '#B45309', { pos: [0, 0.39, 0], rot: [0, Math.PI / 4, 0] });
      break;
    }
    case 'l_24_wooden_yard_fence': {
      for (const fx of [-0.16, 0, 0.16]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.04, 0.22, 0.04), '#78350F', { pos: [fx, 0.11, 0] });
      }
      pushPart(bk.matte, new THREE.BoxGeometry(0.42, 0.03, 0.02), '#9E5A2B', { pos: [0, 0.08, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.42, 0.03, 0.02), '#9E5A2B', { pos: [0, 0.17, 0] });
      break;
    }
    case 'l_25_cobble_patio_cluster': {
      for (const sx of [-0.1, 0, 0.1]) {
        for (const sz of [-0.1, 0, 0.1]) {
          pushPart(bk.matte, new THREE.BoxGeometry(0.085, 0.024, 0.085), '#E2C07D', { pos: [sx, 0.012, sz] });
        }
      }
      break;
    }
    case 'l_26_bamboo_garden_arch': {
      for (const sx of [-0.18, 0.18]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.024, 0.028, 0.34, 7), '#D9B45A', { pos: [sx, 0.17, 0] });
      }
      pushPart(bk.matte, new THREE.TorusGeometry(0.18, 0.024, 7, 14, Math.PI), '#D9B45A', { pos: [0, 0.34, 0] });
      break;
    }
    case 'l_27_field_watchtower': {
      for (const [px, pz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.022, 0.025, 0.38, 6), '#78350F', { pos: [px, 0.19, pz] });
      }
      pushPart(bk.matte, new THREE.BoxGeometry(0.32, 0.028, 0.32), '#B45309', { pos: [0, 0.2, 0] });
      pushPart(bk.matte, new THREE.ConeGeometry(0.28, 0.15, 4), '#C26D4A', { pos: [0, 0.44, 0], rot: [0, Math.PI / 4, 0] });
      break;
    }
    case 'l_28_double_clay_stove': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.36, 0.16, 0.22), '#C26D4A', { pos: [0, 0.08, 0] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.032, 0.038, 0.16, 7), '#B45309', { pos: [0.12, 0.22, -0.05] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.048, 8, 6), '#F8FAFC', { pos: [0.12, 0.34, -0.05] });
      pushPart(bk.emissive, new THREE.SphereGeometry(0.042, 7, 6), '#F97316', { pos: [-0.08, 0.17, 0] });
      break;
    }
    case 'l_29_simmering_clay_pot': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.11, 0.13, 0.12, 9), '#92400E', { pos: [0, 0.06, 0] });
      pushPart(bk.emissive, new THREE.SphereGeometry(0.05, 7, 6), '#F97316', { pos: [0, 0.09, 0.04] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.11, 10, 8), '#C26D4A', { pos: [0, 0.18, 0], scale: [1, 0.72, 1] });
      break;
    }
    case 'l_30_brown_glazed_jar': {
      pushPart(bk.glossy, new THREE.SphereGeometry(0.14, 12, 10), '#5C3A21', { pos: [0, 0.14, 0], scale: [0.95, 1.25, 0.95] });
      pushPart(bk.glossy, new THREE.TorusGeometry(0.08, 0.02, 6, 12), '#78350F', { pos: [0, 0.28, 0], rot: [Math.PI / 2, 0, 0] });
      break;
    }
    case 'l_31_narrow_neck_amphora': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.11, 10, 8), '#C26D4A', { pos: [0, 0.11, 0], scale: [0.85, 1.25, 0.85] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.055, 0.04, 0.12, 8), '#C26D4A', { pos: [0, 0.25, 0] });
      break;
    }
    case 'l_32_stacked_firewood': {
      for (const [fx, fy] of [[-0.08, 0.035], [0, 0.035], [0.08, 0.035], [-0.04, 0.1], [0.04, 0.1], [0, 0.165]]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.034, 0.034, 0.28, 7), '#9E5A2B', { pos: [fx, fy, 0], rot: [Math.PI / 2, 0, 0] });
      }
      break;
    }
    case 'l_33_chopping_block_axe': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.16, 0.17, 0.14, 12), '#92400E', { pos: [0, 0.07, 0] });
      pushPart(bk.glossy, new THREE.BoxGeometry(0.08, 0.06, 0.02), '#94A3B8', { pos: [0.02, 0.16, 0], rot: [0, 0, -0.3] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.014, 0.016, 0.22, 6), '#78350F', { pos: [0.09, 0.24, 0], rot: [0, 0, -1.1] });
      break;
    }
    case 'l_34_stone_flour_mill': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.17, 0.18, 0.09, 14), '#94A3B8', { pos: [0, 0.045, 0] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.13, 0.14, 0.09, 14), '#CBD5E1', { pos: [0, 0.135, 0] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6), '#92400E', { pos: [0.14, 0.19, 0] });
      break;
    }
    case 'l_35_drying_bamboo_tray': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.24, 0.22, 0.035, 14), '#D9B45A', { pos: [0, 0.02, 0] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.19, 0.19, 0.02, 12), '#FACC15', { pos: [0, 0.035, 0] });
      for (const [cx, cz] of [[0.06, 0.04], [-0.05, 0.06], [0.02, -0.06]]) {
        pushPart(bk.glossy, new THREE.SphereGeometry(0.028, 7, 5), '#EF4444', { pos: [cx, 0.055, cz], scale: [1.8, 0.6, 0.6] });
      }
      break;
    }
    case 'l_36_post_courtyard_lamp': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.024, 0.028, 0.42, 7), '#78350F', { pos: [-0.06, 0.21, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.16, 0.025, 0.025), '#78350F', { pos: [0.02, 0.39, 0] });
      pushPart(bk.emissive, new THREE.CylinderGeometry(0.055, 0.045, 0.1, 6), '#FEF08A', { pos: [0.08, 0.31, 0] });
      break;
    }
    case 'l_37_spotted_deer_cart': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.22, 0.1, 0.16), '#9E5A2B', { pos: [-0.08, 0.12, 0] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.07, 8, 6), '#B45309', { pos: [0.14, 0.14, 0], scale: [1.3, 0.85, 0.75] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.048, 8, 6), '#B45309', { pos: [0.22, 0.24, 0] });
      for (const sz of [-0.09, 0.09]) {
        pushPart(bk.matte, new THREE.TorusGeometry(0.055, 0.012, 6, 12), '#78350F', { pos: [-0.14, 0.06, sz] });
        pushPart(bk.matte, new THREE.TorusGeometry(0.055, 0.012, 6, 12), '#78350F', { pos: [-0.02, 0.06, sz] });
      }
      break;
    }
    case 'l_38_hen_and_chicks': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.09, 10, 8), '#C26D4A', { pos: [0, 0.1, 0], scale: [1.2, 0.95, 0.9] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.022, 6, 5), '#EF4444', { pos: [0.06, 0.2, 0] });
      for (const [cx, cz] of [[-0.14, 0.08], [0.14, 0.09]]) {
        pushPart(bk.matte, new THREE.SphereGeometry(0.042, 8, 6), '#FACC15', { pos: [cx, 0.045, cz] });
      }
      break;
    }
    case 'l_39_sleeping_tabby_cat': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.11, 10, 8), '#F59E0B', { pos: [0, 0.06, 0], scale: [1.25, 0.65, 1.05] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.068, 9, 7), '#FBBF24', { pos: [0.08, 0.09, 0.03] });
      break;
    }
    case 'l_40_autumn_butterflies': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.012, 0.014, 0.14, 5), '#4D7C0F', { pos: [0, 0.07, 0] });
      pushPart(bk.emissive, new THREE.SphereGeometry(0.04, 7, 6), '#F97316', { pos: [0, 0.15, 0] });
      for (const [bx, by, bz] of [[-0.08, 0.24, 0], [0.09, 0.27, -0.02]]) {
        pushPart(bk.glossy, new THREE.BoxGeometry(0.08, 0.01, 0.06), '#FACC15', { pos: [bx, by, bz], rot: [0.3, 0, bx < 0 ? 0.5 : -0.5] });
      }
      break;
    }
    case 'l_41_sparrow_on_post': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.055, 0.06, 0.18, 8), '#92400E', { pos: [0, 0.09, 0] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.065, 9, 7), '#A87043', { pos: [0, 0.23, 0], scale: [1.2, 0.9, 0.9] });
      break;
    }
    case 'l_42_silver_creek_fish': {
      for (const [fx, fz] of [[-0.06, 0.06], [0.06, -0.06]]) {
        pushPart(bk.glossy, new THREE.SphereGeometry(0.05, 8, 6), '#CBD5E1', { pos: [fx, 0.05, fz], scale: [1.9, 0.65, 0.7] });
      }
      break;
    }
    case 'l_43_grain_wheelbarrow': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.24, 0.1, 0.16), '#9E5A2B', { pos: [0, 0.12, 0] });
      pushPart(bk.matte, new THREE.TorusGeometry(0.065, 0.016, 6, 12), '#78350F', { pos: [0.16, 0.07, 0] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.095, 8, 6), '#F5B82E', { pos: [0, 0.18, 0], scale: [1.2, 0.55, 0.9] });
      break;
    }
    case 'l_44_trail_stepping_stones': {
      for (const [sx, sz] of [[-0.14, 0.08], [-0.04, -0.05], [0.06, 0.05], [0.15, -0.06]]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.095, 0.024, 0.07), '#BEB49E', { pos: [sx, 0.012, sz] });
      }
      break;
    }
    case 'l_45_stream_moss_boulder': {
      pushPart(bk.matte, new THREE.DodecahedronGeometry(0.18, 0), '#78716C', { pos: [0, 0.07, 0], scale: [1.3, 0.72, 1.05] });
      pushPart(bk.foliage, new THREE.SphereGeometry(0.14, 9, 7), '#3F6212', { pos: [0, 0.12, 0], scale: [1.15, 0.55, 0.95] });
      break;
    }
    case 'l_46_wooden_signpost': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.022, 0.026, 0.36, 7), '#78350F', { pos: [0, 0.18, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.22, 0.055, 0.02), '#D9B45A', { pos: [0.03, 0.31, 0.01] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.2, 0.055, 0.02), '#C89E4C', { pos: [-0.03, 0.24, -0.01] });
      break;
    }
    case 'l_47_fallen_ginkgo_leaves': {
      pushPart(bk.foliage, new THREE.SphereGeometry(0.14, 8, 6), '#65A30D', { pos: [0, 0.025, 0], scale: [1.3, 0.35, 1.1] });
      for (const [lx, lz] of [[-0.08, 0.05], [0.07, -0.04], [0, 0.08], [-0.05, -0.07]]) {
        pushPart(bk.foliage, new THREE.CylinderGeometry(0.035, 0.01, 0.01, 5), '#FACC15', { pos: [lx, 0.05, lz] });
      }
      break;
    }
    case 'l_48_hollow_moss_log': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.085, 0.095, 0.36, 9), '#78350F', { pos: [0, 0.085, 0], rot: [0, 0.3, Math.PI / 2] });
      pushPart(bk.foliage, new THREE.SphereGeometry(0.09, 8, 6), '#65A30D', { pos: [0, 0.14, 0], scale: [1.5, 0.5, 0.9] });
      break;
    }
    case 'l_49_creekbed_pebble_cluster': {
      for (const [px, pz, r] of [[-0.08, 0.03, 0.065], [0.06, -0.04, 0.08], [0.08, 0.07, 0.05], [-0.04, -0.08, 0.045]]) {
        pushPart(bk.matte, new THREE.SphereGeometry(r, 8, 6), '#A8A29E', { pos: [px, r * 0.5, pz], scale: [1.2, 0.58, 1.0] });
      }
      break;
    }
    case 'l_50_low_tea_table': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.32, 0.035, 0.22), '#9E5A2B', { pos: [0, 0.11, 0] });
      for (const [lx, lz] of [[-0.12, -0.08], [0.12, -0.08], [-0.12, 0.08], [0.12, 0.08]]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.03, 0.11, 0.03), '#78350F', { pos: [lx, 0.055, lz] });
      }
      pushPart(bk.glossy, new THREE.SphereGeometry(0.058, 9, 7), '#C26D4A', { pos: [0, 0.16, 0] });
      break;
    }

    // ===================== THIÊN GIỚI (1–50 · 0% RỒNG) =====================
    case 's_01_faceted_jade_island': {
      pushPart(bk.matte, new THREE.ConeGeometry(0.24, 0.32, 6), '#6BAEA0', { pos: [0, 0.16, 0], rot: [Math.PI, 0, 0] });
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.23, 0.24, 0.05, 8), '#4D9E32', { pos: [0, 0.32, 0] });
      break;
    }
    case 's_02_jade_mountain_peak': {
      pushPart(bk.glossy, new THREE.ConeGeometry(0.18, 0.5, 5), '#4E9A8A', { pos: [0, 0.25, 0] });
      pushPart(bk.glossy, new THREE.ConeGeometry(0.11, 0.32, 5), '#6BAEA0', { pos: [0.11, 0.16, 0.04] });
      break;
    }
    case 's_03_floating_rock_pillar': {
      pushPart(bk.matte, new THREE.ConeGeometry(0.1, 0.42, 6), '#81A99C', { pos: [0, 0.21, 0], rot: [Math.PI, 0, 0] });
      pushPart(bk.foliage, new THREE.SphereGeometry(0.085, 8, 6), '#65A30D', { pos: [0, 0.42, 0], scale: [1.1, 0.5, 1.1] });
      break;
    }
    case 's_04_emerald_crystals': {
      for (const [cx, h, rz] of [[0, 0.38, 0], [-0.09, 0.26, 0.24], [0.09, 0.28, -0.22]]) {
        pushPart(bk.glossy, new THREE.ConeGeometry(0.065, h, 6), '#10B981', { pos: [cx, h * 0.5, 0], rot: [0, 0, rz] });
      }
      break;
    }
    case 's_05_rounded_cloud_stones': {
      for (const [sx, sz, r] of [[-0.08, 0.06, 0.09], [0.09, -0.04, 0.11], [0.04, 0.11, 0.065], [-0.11, -0.07, 0.06]]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(r, r * 1.05, 0.025, 10), '#F8FAFC', { pos: [sx, 0.015, sz], scale: [1.25, 1, 0.85] });
      }
      break;
    }
    case 's_06_marble_carved_stairs': {
      for (let i = 0; i < 4; i += 1) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.24, 0.055, 0.08), '#E2E8F0', { pos: [0, 0.03 + i * 0.055, 0.12 - i * 0.075] });
      }
      break;
    }
    case 's_07_taihu_scholar_rock': {
      pushPart(bk.matte, new THREE.TorusGeometry(0.11, 0.048, 7, 12), '#E2D8C8', { pos: [0, 0.14, 0] });
      pushPart(bk.matte, new THREE.TorusGeometry(0.08, 0.042, 7, 10), '#D6C8B4', { pos: [0.04, 0.26, 0], rot: [0, 0.5, 0] });
      break;
    }
    case 's_08_drifting_marble_orb': {
      pushPart(bk.glossy, new THREE.SphereGeometry(0.16, 14, 10), '#E2D8C8', { pos: [0, 0.2, 0] });
      break;
    }
    case 's_09_peach_blossom_tree':
      addCanopyTree(bk, '#6A3D1F', ['#FDA4AF', '#FBCFE8', '#F9A8D4', '#FECDD3'], 1);
      break;
    case 's_10_cliff_cloud_pine': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.04, 0.065, 0.42, 7), '#5C3A21', { pos: [-0.04, 0.2, 0], rot: [0, 0, -0.45] });
      for (const [fx, fy] of [[-0.08, 0.36], [0.12, 0.42], [0.22, 0.3]]) {
        pushPart(bk.foliage, new THREE.SphereGeometry(0.13, 9, 7), '#15803D', { pos: [fx, fy, 0], scale: [1.3, 0.5, 1.05] });
      }
      break;
    }
    case 's_11_white_jade_bamboo': {
      for (const [bx, bz, h] of [[-0.07, 0.02, 0.56], [0.06, -0.02, 0.64], [0, 0.06, 0.48]]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.022, 0.026, h, 7), '#FEF3C7', { pos: [bx, h * 0.5, bz] });
      }
      break;
    }
    case 's_12_cloud_lotus_gold': {
      addFlowerPetals(bk.glossy, 8, 0.07, 0.06, 0.17, 0.08, -0.8, '#FFFDF9');
      pushPart(bk.emissive, new THREE.SphereGeometry(0.05, 8, 6), '#FACC15', { pos: [0, 0.08, 0] });
      break;
    }
    case 's_13_jade_orchid_spray': {
      pushPart(bk.foliage, new THREE.TorusGeometry(0.14, 0.012, 6, 12, Math.PI * 0.8), '#10B981', { pos: [0, 0.14, 0], rot: [0, 0, 0.3] });
      for (const [ox, oy] of [[-0.06, 0.24], [0.05, 0.2], [0.12, 0.12]]) {
        pushPart(bk.glossy, new THREE.SphereGeometry(0.045, 7, 6), '#6EE7B7', { pos: [ox, oy, 0] });
      }
      break;
    }
    case 's_14_lingzhi_mushrooms': {
      for (const [lx, ly, r] of [[0, 0.18, 0.12], [-0.1, 0.11, 0.07], [0.1, 0.12, 0.075]]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.022, 0.028, ly, 6), '#FB7185', { pos: [lx, ly * 0.5, 0] });
        pushPart(bk.glossy, new THREE.CylinderGeometry(r, r * 0.8, 0.035, 9), '#F43F5E', { pos: [lx, ly, 0] });
      }
      break;
    }
    case 's_15_star_moss_cushion': {
      pushPart(bk.foliage, new THREE.SphereGeometry(0.19, 10, 8), '#4D9E32', { pos: [0, 0.04, 0], scale: [1.3, 0.45, 1.1] });
      for (const [fx, fz] of [[-0.08, 0.05], [0.07, -0.04], [0.02, 0.08]]) {
        pushPart(bk.emissive, new THREE.SphereGeometry(0.026, 6, 6), '#FEF08A', { pos: [fx, 0.1, fz] });
      }
      break;
    }
    case 's_16_white_plum_pot': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.14, 0.11, 0.08, 10), '#A8A29E', { pos: [0, 0.04, 0] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.022, 0.03, 0.26, 6), '#78350F', { pos: [0, 0.18, 0], rot: [0, 0, -0.25] });
      for (const [fx, fy] of [[-0.06, 0.28], [0.08, 0.34], [0.02, 0.24]]) {
        pushPart(bk.glossy, new THREE.SphereGeometry(0.042, 7, 6), '#FFFDF9', { pos: [fx, fy, 0] });
      }
      break;
    }
    case 's_17_petal_breeze_trail': {
      for (let i = 0; i < 6; i += 1) {
        pushPart(bk.glossy, new THREE.SphereGeometry(0.036, 6, 5), '#FDA4AF', {
          pos: [-0.2 + i * 0.08, 0.08 + Math.sin(i * 1.1) * 0.06, Math.cos(i) * 0.05],
          scale: [1.5, 0.35, 0.8],
        });
      }
      break;
    }
    case 's_18_khue_van_mini_tower': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.34, 0.08, 0.34), '#E2E8F0', { pos: [0, 0.04, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.26, 0.18, 0.26), '#991B1B', { pos: [0, 0.17, 0] });
      pushPart(bk.glossy, new THREE.ConeGeometry(0.28, 0.12, 4), '#489F8B', { pos: [0, 0.31, 0], rot: [0, Math.PI / 4, 0] });
      pushPart(bk.emissive, new THREE.SphereGeometry(0.065, 8, 6), '#FACC15', { pos: [0, 0.36, 0] });
      pushPart(bk.glossy, new THREE.ConeGeometry(0.21, 0.12, 4), '#489F8B', { pos: [0, 0.48, 0], rot: [0, Math.PI / 4, 0] });
      break;
    }
    case 's_19_hex_tea_gazebo': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.2, 0.22, 0.06, 6), '#CBD5E1', { pos: [0, 0.03, 0] });
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        pushPart(bk.matte, new THREE.CylinderGeometry(0.016, 0.016, 0.24, 6), '#B91C1C', { pos: [Math.cos(a) * 0.15, 0.18, Math.sin(a) * 0.15] });
      }
      pushPart(bk.glossy, new THREE.ConeGeometry(0.26, 0.16, 6), '#489F8B', { pos: [0, 0.37, 0] });
      break;
    }
    case 's_20_cloud_tam_quan_gate': {
      for (const px of [-0.2, -0.07, 0.07, 0.2]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.018, 0.02, px === -0.07 || px === 0.07 ? 0.38 : 0.28, 6), '#B91C1C', { pos: [px, px === -0.07 || px === 0.07 ? 0.19 : 0.14, 0] });
      }
      pushPart(bk.glossy, new THREE.BoxGeometry(0.26, 0.06, 0.12), '#489F8B', { pos: [0, 0.39, 0] });
      pushPart(bk.glossy, new THREE.BoxGeometry(0.18, 0.05, 0.1), '#489F8B', { pos: [-0.14, 0.29, 0] });
      pushPart(bk.glossy, new THREE.BoxGeometry(0.18, 0.05, 0.1), '#489F8B', { pos: [0.14, 0.29, 0] });
      break;
    }
    case 's_21_vermilion_balustrade': {
      for (const fx of [-0.16, 0, 0.16]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.036, 0.18, 0.036), '#991B1B', { pos: [fx, 0.09, 0] });
      }
      pushPart(bk.matte, new THREE.BoxGeometry(0.38, 0.025, 0.025), '#B91C1C', { pos: [0, 0.15, 0] });
      break;
    }
    case 's_22_curved_stone_bridge': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.46, 0.04, 0.2), '#E2E8F0', { pos: [0, 0.09, 0] });
      for (const sz of [-0.085, 0.085]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.44, 0.025, 0.02), '#CBD5E1', { pos: [0, 0.16, sz] });
      }
      break;
    }
    case 's_23_cloud_incense_censer': {
      pushPart(bk.glossy, new THREE.SphereGeometry(0.12, 10, 8), '#A16207', { pos: [0, 0.14, 0], scale: [1.1, 0.85, 1.1] });
      pushPart(bk.glossy, new THREE.ConeGeometry(0.09, 0.07, 8), '#CA8A04', { pos: [0, 0.24, 0] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.045, 7, 6), '#FFFDF9', { pos: [0.02, 0.34, 0] });
      break;
    }
    case 's_24_cloud_carved_stele': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.24, 0.06, 0.14), '#D6D3D1', { pos: [0, 0.03, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.18, 0.34, 0.06), '#E7E5E4', { pos: [0, 0.23, 0] });
      break;
    }
    case 's_25_sky_tier_lantern': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.06, 0.09, 0.22, 6), '#D6D3D1', { pos: [0, 0.11, 0] });
      pushPart(bk.emissive, new THREE.BoxGeometry(0.09, 0.08, 0.09), '#FEF08A', { pos: [0, 0.25, 0] });
      pushPart(bk.matte, new THREE.ConeGeometry(0.13, 0.09, 4), '#BEB49E', { pos: [0, 0.33, 0], rot: [0, Math.PI / 4, 0] });
      break;
    }
    case 's_26_brush_stand_rack': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.32, 0.03, 0.1), '#451A03', { pos: [0, 0.015, 0] });
      for (const sx of [-0.14, 0.14]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.024, 0.32, 0.024), '#451A03', { pos: [sx, 0.17, 0] });
      }
      pushPart(bk.matte, new THREE.BoxGeometry(0.32, 0.024, 0.024), '#451A03', { pos: [0, 0.32, 0] });
      for (const bx of [-0.07, 0, 0.07]) {
        pushPart(bk.matte, new THREE.CylinderGeometry(0.01, 0.012, 0.2, 6), '#78350F', { pos: [bx, 0.19, 0] });
        pushPart(bk.matte, new THREE.ConeGeometry(0.016, 0.05, 6), '#FFFDF9', { pos: [bx, 0.07, 0], rot: [Math.PI, 0, 0] });
      }
      break;
    }
    case 's_27_duanxi_inkstone': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.18, 0.19, 0.06, 14), '#334155', { pos: [0, 0.03, 0] });
      pushPart(bk.glossy, new THREE.CylinderGeometry(0.11, 0.11, 0.02, 12), '#0F172A', { pos: [0, 0.055, 0] });
      break;
    }
    case 's_28_gilded_inkstick': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.28, 0.055, 0.11), '#1E293B', { pos: [0, 0.028, 0] });
      pushPart(bk.emissive, new THREE.BoxGeometry(0.16, 0.01, 0.06), '#FACC15', { pos: [0, 0.058, 0] });
      break;
    }
    case 's_29_xuan_paper_scroll': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.28, 0.02, 0.22), '#FFFDF9', { pos: [0, 0.05, 0], rot: [0.22, 0, 0] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.036, 0.036, 0.3, 8), '#F8FAFC', { pos: [0, 0.09, -0.1], rot: [0, 0, Math.PI / 2] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.022, 0.022, 0.34, 7), '#92400E', { pos: [0, 0.03, 0.1], rot: [0, 0, Math.PI / 2] });
      break;
    }
    case 's_30_jade_bamboo_weight': {
      pushPart(bk.glossy, new THREE.BoxGeometry(0.32, 0.045, 0.065), '#6EE7B7', { pos: [0, 0.025, 0] });
      break;
    }
    case 's_31_lotus_finial_seal': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.16, 0.14, 0.16), '#F8FAFC', { pos: [0, 0.09, 0] });
      pushPart(bk.glossy, new THREE.BoxGeometry(0.162, 0.04, 0.162), '#B91C1C', { pos: [0, 0.02, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.062, 10, 8), '#FDA4AF', { pos: [0, 0.2, 0], scale: [0.95, 1.25, 0.95] });
      break;
    }
    case 's_32_guqin_stone_table': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.38, 0.04, 0.18), '#CBD5E1', { pos: [0, 0.1, 0] });
      for (const sx of [-0.15, 0.15]) {
        pushPart(bk.matte, new THREE.BoxGeometry(0.04, 0.1, 0.16), '#94A3B8', { pos: [sx, 0.05, 0] });
      }
      pushPart(bk.matte, new THREE.BoxGeometry(0.32, 0.028, 0.085), '#78350F', { pos: [0, 0.135, 0] });
      break;
    }
    case 's_33_marble_go_board': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.28, 0.055, 0.28), '#F8FAFC', { pos: [0, 0.028, 0] });
      for (const [gx, gz, col] of [[-0.06, -0.04, '#1E293B'], [0.05, 0.05, '#1E293B'], [0.06, -0.06, '#FFFDF9'], [-0.04, 0.06, '#FFFDF9']] as const) {
        pushPart(bk.glossy, new THREE.CylinderGeometry(0.024, 0.024, 0.015, 8), col, { pos: [gx, 0.06, gz] });
      }
      break;
    }
    case 's_34_jade_tea_tray': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.3, 0.032, 0.2), '#9E5A2B', { pos: [0, 0.016, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.06, 9, 7), '#6EE7B7', { pos: [0.06, 0.07, 0] });
      for (const [tx, tz] of [[-0.06, -0.04], [-0.06, 0.04], [-0.02, 0]]) {
        pushPart(bk.glossy, new THREE.CylinderGeometry(0.022, 0.018, 0.03, 7), '#A7F3D0', { pos: [tx, 0.048, tz] });
      }
      break;
    }
    case 's_35_peach_fluffy_cloud': {
      for (const [cx, cy, cz, r] of [[0, 0.1, 0, 0.15], [-0.14, 0.07, 0.02, 0.11], [0.14, 0.08, -0.02, 0.11]]) {
        pushPart(bk.matte, new THREE.SphereGeometry(r, 9, 7), '#FDE8E0', { pos: [cx, cy, cz], scale: [1.2, 0.72, 1.0] });
      }
      break;
    }
    case 's_36_golden_scroll_cloud': {
      for (const [cx, cy, r] of [[0, 0.1, 0.12], [-0.11, 0.08, 0.09], [0.12, 0.08, 0.08]]) {
        pushPart(bk.emissive, new THREE.TorusGeometry(r, 0.026, 6, 12), '#FDE047', { pos: [cx, cy, 0] });
      }
      break;
    }
    case 's_37_kongming_sky_lantern': {
      pushPart(bk.emissive, new THREE.CylinderGeometry(0.11, 0.075, 0.22, 7), '#FBBF24', { pos: [0, 0.16, 0] });
      break;
    }
    case 's_38_jade_wind_ribbon': {
      pushPart(bk.glossy, new THREE.TorusGeometry(0.22, 0.024, 6, 14, Math.PI * 0.7), '#5EEAD4', { pos: [-0.08, 0.08, 0], rot: [Math.PI / 2 - 0.3, 0, 0.4] });
      pushPart(bk.emissive, new THREE.TorusGeometry(0.22, 0.01, 5, 14, Math.PI * 0.7), '#FACC15', { pos: [-0.08, 0.095, 0], rot: [Math.PI / 2 - 0.3, 0, 0.4] });
      break;
    }
    case 's_39_bronze_wind_chime': {
      pushPart(bk.matte, new THREE.BoxGeometry(0.14, 0.024, 0.024), '#78350F', { pos: [0, 0.34, 0] });
      pushPart(bk.glossy, new THREE.CylinderGeometry(0.04, 0.075, 0.12, 9), '#B45309', { pos: [0, 0.24, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.025, 0.09, 0.01), '#D97706', { pos: [0, 0.1, 0] });
      break;
    }
    case 's_40_kui_star_halo': {
      pushPart(bk.emissive, new THREE.OctahedronGeometry(0.12, 0), '#FEF08A', { pos: [0, 0.16, 0], scale: [1, 1, 0.45] });
      pushPart(bk.emissive, new THREE.TorusGeometry(0.18, 0.012, 6, 16), '#FDE047', { pos: [0, 0.16, 0], rot: [Math.PI / 2 - 0.3, 0, 0] });
      break;
    }
    case 's_41_shooting_star_gem': {
      pushPart(bk.emissive, new THREE.OctahedronGeometry(0.09, 0), '#FACC15', { pos: [-0.08, 0.14, 0] });
      pushPart(bk.glossy, new THREE.ConeGeometry(0.045, 0.24, 6), '#FDE047', { pos: [0.05, 0.2, 0], rot: [0, 0, -Math.PI / 2 + 0.45] });
      break;
    }
    case 's_42_crescent_halo_ring': {
      pushPart(bk.emissive, new THREE.TorusGeometry(0.16, 0.026, 6, 18, Math.PI * 1.3), '#FEF3C7', { pos: [0, 0.2, 0], rot: [0, 0, 0.65] });
      break;
    }
    case 's_43_jade_mist_whorl': {
      pushPart(bk.matte, new THREE.DodecahedronGeometry(0.1, 0), '#94A3B8', { pos: [0, 0.06, 0] });
      pushPart(bk.glossy, new THREE.TorusGeometry(0.15, 0.028, 6, 14, Math.PI * 1.4), '#99F6E4', { pos: [0, 0.16, 0], rot: [Math.PI / 2 - 0.2, 0, 0] });
      break;
    }
    case 's_44_white_crane_soaring': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.085, 9, 7), '#FFFDF9', { pos: [0, 0.16, 0], scale: [1.5, 0.7, 0.8] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.32, 0.018, 0.1), '#F8FAFC', { pos: [0, 0.18, 0.12], rot: [0.2, 0.25, 0] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.32, 0.018, 0.1), '#F8FAFC', { pos: [0, 0.18, -0.12], rot: [-0.2, -0.25, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.026, 6, 5), '#EF4444', { pos: [0.18, 0.24, 0] });
      break;
    }
    case 's_45_resting_young_crane': {
      pushPart(bk.foliage, new THREE.CylinderGeometry(0.16, 0.18, 0.04, 9), '#65A30D', { pos: [0, 0.02, 0] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.09, 9, 7), '#FFFDF9', { pos: [0, 0.1, 0], scale: [1.2, 0.85, 0.9] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.02, 0.024, 0.14, 6), '#FFFDF9', { pos: [0.06, 0.2, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.022, 6, 5), '#EF4444', { pos: [0.06, 0.28, 0] });
      break;
    }
    case 's_46_ink_swallow_trio': {
      for (const [sx, sy, sz] of [[0, 0.2, 0], [-0.13, 0.12, 0.1], [0.12, 0.14, -0.09]]) {
        pushPart(bk.matte, new THREE.ConeGeometry(0.032, 0.12, 5), '#1E293B', { pos: [sx, sy, sz], rot: [0, 0, Math.PI / 2] });
        pushPart(bk.matte, new THREE.BoxGeometry(0.045, 0.008, 0.16), '#334155', { pos: [sx, sy + 0.01, sz] });
      }
      break;
    }
    case 's_47_jade_rabbit_scroll': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.095, 10, 8), '#FFFDF9', { pos: [0, 0.1, 0] });
      pushPart(bk.matte, new THREE.SphereGeometry(0.075, 9, 7), '#FFFDF9', { pos: [0, 0.21, 0.02] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.018, 0.022, 0.12, 6), '#FBCFE8', { pos: [-0.03, 0.3, 0], rot: [0, 0, 0.2] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.018, 0.022, 0.12, 6), '#FBCFE8', { pos: [0.03, 0.3, 0], rot: [0, 0, -0.2] });
      pushPart(bk.matte, new THREE.CylinderGeometry(0.024, 0.024, 0.14, 7), '#F5E1A4', { pos: [0, 0.12, 0.09], rot: [0, 0, Math.PI / 2] });
      break;
    }
    case 's_48_armillary_sphere_cloud': {
      pushPart(bk.matte, new THREE.SphereGeometry(0.11, 8, 6), '#FFF7E8', { pos: [0, 0.04, 0], scale: [1.3, 0.45, 1.1] });
      pushPart(bk.glossy, new THREE.TorusGeometry(0.14, 0.016, 7, 16), '#CA8A04', { pos: [0, 0.22, 0], rot: [0.4, 0.3, 0] });
      pushPart(bk.glossy, new THREE.TorusGeometry(0.14, 0.016, 7, 16), '#D97706', { pos: [0, 0.22, 0], rot: [-0.4, 1.1, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.048, 8, 6), '#EAB308', { pos: [0, 0.22, 0] });
      break;
    }
    case 's_49_jade_gourd_tassel': {
      pushPart(bk.glossy, new THREE.SphereGeometry(0.11, 10, 8), '#34D399', { pos: [0, 0.1, 0] });
      pushPart(bk.glossy, new THREE.SphereGeometry(0.075, 10, 8), '#6EE7B7', { pos: [0, 0.23, 0] });
      pushPart(bk.matte, new THREE.TorusGeometry(0.068, 0.014, 6, 12), '#EF4444', { pos: [0, 0.17, 0], rot: [Math.PI / 2, 0, 0] });
      break;
    }
    case 's_50_landscape_folding_fan': {
      pushPart(bk.matte, new THREE.CylinderGeometry(0.24, 0.05, 0.02, 10, 1, false, -0.95, 1.9), '#ECFDF5', { pos: [0, 0.14, 0], rot: [0.35, 0, 0] });
      pushPart(bk.matte, new THREE.TorusGeometry(0.15, 0.018, 5, 10, 1.6), '#10B981', { pos: [0, 0.16, 0.02], rot: [0.35, 0, 0.8] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.025, 0.24, 0.02), '#78350F', { pos: [-0.07, 0.1, 0.02], rot: [0.35, 0, 0.65] });
      pushPart(bk.matte, new THREE.BoxGeometry(0.025, 0.24, 0.02), '#78350F', { pos: [0.07, 0.1, 0.02], rot: [0.35, 0, -0.65] });
      break;
    }
    default: {
      pushPart(bk.glossy, new THREE.OctahedronGeometry(0.16, 0), '#10B981', { pos: [0, 0.16, 0] });
      break;
    }
  }
  return bk;
}

function getWorldMatteMat(): THREE.MeshStandardMaterial {
  return getSharedStandardMaterial('world-vc-matte', { vertexColors: true, roughness: 0.66, metalness: 0.04 });
}
function getWorldGlossyMat(): THREE.MeshStandardMaterial {
  return getSharedStandardMaterial('world-vc-glossy', { vertexColors: true, roughness: 0.24, metalness: 0.18 });
}
function getWorldFoliageMat(): THREE.MeshStandardMaterial {
  return getSharedStandardMaterial('world-vc-foliage', { vertexColors: true, roughness: 0.56, side: THREE.DoubleSide });
}
function getWorldEmissiveMat(): THREE.MeshStandardMaterial {
  return getSharedStandardMaterial('world-vc-emissive', {
    vertexColors: true,
    roughness: 0.24,
    emissive: '#F59E0B',
    emissiveIntensity: 0.45,
  });
}

/**
 * Tạo bản mẫu Sách Bật Nổi 2.5D xoay 360° trong Bảo Tàng cho bất kỳ vật phẩm nào trong 150 món.
 */
export function createWorldArtifactPreviewMesh(id: string): THREE.Group {
  const entry = POPUP_WORLD_ATLAS_ENTRIES[id];
  if (entry) {
    const height = Math.min(1.55, Math.max(0.88, 1.32 / Math.max(0.62, entry.aspect)));
    return createPopUpStandeeGroup(entry, {
      height,
      tiltX: -0.16,
      withWoodBase: entry.atlas !== 'water',
      withShadow: true,
      shadowScale: 1.05,
      mode: 'standee',
      seamless: entry.atlas === 'water',
    });
  }

  const bk = buildWorldArtifactBuckets(id);
  const root = new THREE.Group();
  const entries: Array<[THREE.BufferGeometry[], THREE.MeshStandardMaterial, boolean]> = [
    [bk.matte, getWorldMatteMat(), true],
    [bk.glossy, getWorldGlossyMat(), true],
    [bk.foliage, getWorldFoliageMat(), true],
    [bk.emissive, getWorldEmissiveMat(), false],
  ];
  for (const [parts, mat, shadow] of entries) {
    if (parts.length === 0) continue;
    const mesh = new THREE.Mesh(mergeColoredGeometries(parts), mat);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    root.add(mesh);
    for (const p of parts) p.dispose();
  }

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxSpan = Math.max(size.x, size.y, size.z, 0.25);
  const s = 1.35 / maxSpan;
  root.scale.setScalar(s);
  root.position.set(-center.x * s, -box.min.y * s, -center.z * s);

  const wrapper = new THREE.Group();
  wrapper.add(root);
  return wrapper;
}

// =====================================================================
// QUY HOẠCH V9: MỖI CÕI GOM ĐỦ 50 MÓN VÀO 6 CỤM CÂU CHUYỆN ĐÚNG TỈ LỆ
// =====================================================================

const WATER_PLACEMENTS: WorldPopUpPlacement[] = [
  // 10 món kiến trúc/địa hình đã vẽ liền mạch trên bản đồ nền Gemini V10 (khai báo để đủ 50/50 IDs, KHÔNG dán đè trùng)
  { id: 'w_27_stilt_house_pavilion', x: -7.2, z: -6.8, yOffset: 0, ry: 0, height: 1.0, integratedInBackdrop: true },
  { id: 'w_28_wooden_pier', x: -4.2, z: -2.2, yOffset: 0, ry: 0, height: 0.8, integratedInBackdrop: true },
  { id: 'w_29_mooring_bollard', x: 5.6, z: -4.2, yOffset: 0, ry: 0, height: 0.5, integratedInBackdrop: true },
  { id: 'w_30_moored_skiff', x: 7.8, z: -3.8, yOffset: 0, ry: 0, height: 0.8, integratedInBackdrop: true },
  { id: 'w_31_bamboo_footbridge', x: -9.0, z: 6.5, yOffset: 0, ry: 0, height: 0.9, integratedInBackdrop: true },
  { id: 'w_32_heart_lamp_tower', x: 0.55, z: -5.8, yOffset: 0, ry: 0, height: 1.0, integratedInBackdrop: true },
  { id: 'w_33_moss_stone_lantern', x: -7.2, z: -6.8, yOffset: 0, ry: 0, height: 0.8, integratedInBackdrop: true },
  { id: 'w_34_jetty_arch_gate', x: 8.6, z: -7.2, yOffset: 0, ry: 0, height: 0.9, integratedInBackdrop: true },
  { id: 'w_46_two_tone_moss_rock', x: -7.4, z: 3.1, yOffset: 0, ry: 0, height: 0.8, integratedInBackdrop: true },
  { id: 'w_48_white_sandbar_pebbles', x: -6.5, z: 6.8, yOffset: 0, ry: 0, height: 0.8, integratedInBackdrop: true },

  // 3 nhóm cá bơi lượn được dựng ở Lớp 2 dưới mặt nước trong WaterBiomeAdapter (không đứng im trên mặt nước)
  { id: 'w_19_koi_kohaku', x: -2.2, z: 1.4, yOffset: 0, ry: 0, height: 0.5, integratedInBackdrop: true },
  { id: 'w_20_koi_yamabuki', x: 2.3, z: -0.6, yOffset: 0, ry: 0, height: 0.5, integratedInBackdrop: true },
  { id: 'w_21_minnow_trio', x: -3.4, z: 3.2, yOffset: 0, ry: 0, height: 0.45, integratedInBackdrop: true },

  // Cụm 1: Đồ sinh hoạt bến Nhà Mẹ Tần (Tây-Bắc, sát mép cầu tàu [-4.2, -2.2] & thềm [-7.2, -6.8])
  { id: 'w_37_lotus_wicker_basket', x: -5.3, z: -3.5, yOffset: 0.04, ry: 0.15, height: 0.44 },
  { id: 'w_38_jade_rain_jar', x: -4.2, z: -5.1, yOffset: 0.06, ry: 0.1, height: 0.52 },
  { id: 'w_41_conical_hat_stool', x: -5.9, z: -3.1, yOffset: 0.04, ry: 0.15, height: 0.44 },
  { id: 'w_50_potted_mini_lotus', x: -6.6, z: -2.6, yOffset: 0.04, ry: 0.1, height: 0.46 },
  { id: 'w_39_bamboo_punt_pole', x: -3.8, z: -2.6, yOffset: 0.02, ry: 0.2, height: 0.62 },

  // Cụm 2: Ngư cụ bến Lều Tre (Đông-Bắc, quanh [8.6, -7.2])
  { id: 'w_09_bank_bamboo', x: 10.6, z: -4.8, yOffset: 0.05, ry: -0.1, height: 0.96 },
  { id: 'w_42_wooden_wash_tub', x: 6.9, z: -4.9, yOffset: 0.05, ry: -0.1, height: 0.42 },
  { id: 'w_40_wooden_paddle', x: 5.9, z: -3.8, yOffset: 0.02, ry: -0.2, height: 0.52 },
  { id: 'w_45_oval_hanging_lantern', x: 6.3, z: -6.4, yOffset: 0.08, ry: -0.1, height: 0.56 },
  { id: 'w_35_woven_fish_trap', x: 9.4, z: -3.4, yOffset: 0.02, ry: -0.15, height: 0.44 },
  { id: 'w_36_conical_fish_scoop', x: 10.1, z: -3.9, yOffset: 0.03, ry: -0.1, height: 0.48 },

  // Cụm 3: Bãi Cát Nắng Tây-Nam (hài hòa quanh cầu tre [-9, 6.5] & đá rêu [-7.4, 3.1])
  { id: 'w_22_pond_turtle', x: -7.4, z: 3.0, yOffset: 0.05, ry: 0.12, height: 0.44 },
  { id: 'w_47_zen_pebble_stack', x: -5.1, z: 6.2, yOffset: 0.02, ry: -0.1, height: 0.46 },
  { id: 'w_49_shells_sand_star', x: -6.2, z: 7.5, yOffset: -0.01, ry: 0.25, height: 0.56, mode: 'ground-flat' },
  { id: 'w_23_snail_crab_pebble', x: -4.1, z: 6.9, yOffset: 0.01, ry: -0.15, height: 0.42 },
  { id: 'w_07_reed_plumes', x: -10.4, z: 2.0, yOffset: 0.04, ry: 0.1, height: 0.82 },
  { id: 'w_08_cattail_reeds', x: -9.8, z: 3.7, yOffset: 0.03, ry: -0.12, height: 0.78 },

  // Cụm 4: Đầm Sen Đông-Nam ([+4.4..+11.2, +2.2..+8.8])
  { id: 'w_01_lotus_leaf_mature', x: 5.5, z: 4.4, yOffset: 0.01, ry: 0.15, height: 0.68, mode: 'ground-flat' },
  { id: 'w_13_lotus_full_bloom', x: 5.6, z: 4.3, yOffset: 0.02, ry: 0.1, height: 0.50 },
  { id: 'w_02_lotus_leaf_funnel', x: 6.8, z: 3.4, yOffset: 0.01, ry: -0.15, height: 0.54 },
  { id: 'w_12_lotus_half_bloom', x: 7.9, z: 5.2, yOffset: 0.02, ry: 0.2, height: 0.46 },
  { id: 'w_11_lotus_bud_pink', x: 6.4, z: 5.7, yOffset: 0.01, ry: 0.1, height: 0.42 },
  { id: 'w_14_lotus_seed_pod', x: 8.8, z: 4.2, yOffset: 0.01, ry: -0.15, height: 0.46 },
  { id: 'w_03_lotus_leaf_notch', x: 4.8, z: 6.2, yOffset: 0.01, ry: 0.4, height: 0.60, mode: 'ground-flat' },
  { id: 'w_24_frog_on_pad', x: 4.8, z: 6.15, yOffset: 0.03, ry: -0.12, height: 0.46, animated: true },
  { id: 'w_04_waterlily_heart_leaf', x: 6.1, z: 7.2, yOffset: 0.01, ry: -0.25, height: 0.60, mode: 'ground-flat' },
  { id: 'w_16_purple_night_lily', x: 6.15, z: 7.1, yOffset: 0.02, ry: 0.15, height: 0.46 },
  { id: 'w_15_white_lotus', x: 7.7, z: 7.8, yOffset: 0.02, ry: -0.2, height: 0.46 },
  { id: 'w_17_sunny_yellow_lily', x: 4.3, z: 4.9, yOffset: 0.02, ry: 0.12, height: 0.44 },
  { id: 'w_06_water_hyacinth', x: 9.4, z: 2.8, yOffset: 0.01, ry: -0.15, height: 0.54 },
  { id: 'w_25_dragonfly_reed', x: 9.8, z: 3.6, yOffset: 0.02, ry: -0.1, height: 0.58, animated: true },
  { id: 'w_05_duckweed_mat', x: 7.0, z: 8.5, yOffset: 0.01, ry: 0.2, height: 0.68, mode: 'ground-flat' },

  // Cụm 5 & 6: Quanh Thạch Đăng & Hoa Đăng trên mặt hồ mở
  { id: 'w_10_hornwort_cluster', x: 2.2, z: -4.8, yOffset: -0.02, ry: -0.15, height: 0.52 },
  { id: 'w_18_drifting_petals', x: -1.1, z: -4.4, yOffset: 0.01, ry: 0.2, height: 0.52, mode: 'ground-flat' },
  { id: 'w_26_pond_duck', x: 2.6, z: 4.5, yOffset: 0.01, ry: 0.1, height: 0.48, animated: true },
  { id: 'w_43_pink_lotus_lantern', x: -2.5, z: -1.6, yOffset: 0.01, ry: 0.1, height: 0.40, animated: true },
  { id: 'w_44_square_wood_lantern', x: 3.3, z: -1.6, yOffset: 0.01, ry: -0.12, height: 0.44, animated: true },
];

const LAND_PLACEMENTS: WorldPopUpPlacement[] = [
  // Cụm 1: Sân Bếp Đỏ Lửa Mẹ An (Tây-Bắc, quanh [-5.4, -1.6], xoay +0.48)
  { id: 'l_28_double_clay_stove', x: -6.45, z: -0.85, yOffset: 0.14, ry: 0.48, height: 0.88 },
  { id: 'l_29_simmering_clay_pot', x: -6.05, z: -0.35, yOffset: 0.14, ry: 0.48, height: 0.72 },
  { id: 'l_30_brown_glazed_jar', x: -4.35, z: -1.95, yOffset: 0.14, ry: 0.48, height: 0.78 },
  { id: 'l_31_narrow_neck_amphora', x: -4.1, z: -1.35, yOffset: 0.14, ry: 0.48, height: 0.72 },
  { id: 'l_32_stacked_firewood', x: -6.95, z: -1.55, yOffset: 0.14, ry: 0.48, height: 0.64 },
  { id: 'l_33_chopping_block_axe', x: -6.55, z: -2.2, yOffset: 0.14, ry: 0.35, height: 0.62 },
  { id: 'l_38_hen_and_chicks', x: -4.9, z: -0.3, yOffset: 0.14, ry: 0.3, height: 0.66, animated: true },
  { id: 'l_24_wooden_yard_fence', x: -6.2, z: 0.25, yOffset: 0.04, ry: 0.48, height: 0.82 },
  { id: 'l_20_kitchen_cottage_mini', x: -7.75, z: -3.6, yOffset: 0.02, ry: 0.48, height: 1.78 },

  // Cụm 2: Sân Trà & Giếng Đá Lão Hưu (Đông-Bắc, quanh [5.4, -2.6], xoay -0.52)
  { id: 'l_26_bamboo_garden_arch', x: 4.2, z: -1.3, yOffset: 0.04, ry: -0.52, height: 1.52 },
  { id: 'l_50_low_tea_table', x: 4.85, z: -1.75, yOffset: 0.14, ry: -0.52, height: 0.68 },
  { id: 'l_39_sleeping_tabby_cat', x: 5.5, z: -1.35, yOffset: 0.14, ry: -0.45, height: 0.62 },
  { id: 'l_23_stone_village_well', x: 6.95, z: -2.15, yOffset: 0.04, ry: -0.48, height: 1.38 },
  { id: 'l_36_post_courtyard_lamp', x: 3.7, z: -1.85, yOffset: 0.04, ry: -0.45, height: 1.42 },
  { id: 'l_06_chrysanthemum_bush', x: 4.35, z: -3.25, yOffset: 0.04, ry: -0.3, height: 0.78 },
  { id: 'l_07_hydrangea_clump', x: 6.45, z: -3.5, yOffset: 0.04, ry: -0.3, height: 0.82 },
  { id: 'l_40_autumn_butterflies', x: 4.5, z: -3.05, yOffset: 0.42, ry: -0.2, height: 0.66, animated: true },

  // Cụm 3: Bến Guồng Nước & Suối Ngọc Uốn Chéo (tách guồng 2.5D ra hạ lưu để không trùng guồng 3D thượng lưu!)
  { id: 'l_21_timber_arch_bridge', x: 4.15, z: 0.25, yOffset: 0.08, ry: -0.35, height: 1.15 },
  { id: 'l_22_bamboo_waterwheel', x: 4.1, z: 5.55, yOffset: -0.1, ry: -0.25, height: 1.38 },
  { id: 'l_19_bamboo_aqueduct', x: 1.35, z: -4.25, yOffset: 0.04, ry: -0.4, height: 1.08 },
  { id: 'l_08_creek_ferns', x: 1.25, z: -1.65, yOffset: 0.02, ry: 0.3, height: 0.78 },
  { id: 'l_45_stream_moss_boulder', x: 1.75, z: 2.35, yOffset: 0.0, ry: -0.25, height: 0.88 },
  { id: 'l_49_creekbed_pebble_cluster', x: 2.95, z: 3.35, yOffset: -0.12, ry: 0.4, height: 0.86, mode: 'ground-flat' },
  { id: 'l_42_silver_creek_fish', x: 2.55, z: 0.15, yOffset: -0.1, ry: 0.35, height: 0.68, mode: 'ground-flat' },
  { id: 'l_41_sparrow_on_post', x: 1.25, z: 1.65, yOffset: 0.04, ry: -0.3, height: 0.7 },

  // Cụm 4: Thửa Ruộng Bậc Thang Mùa Gặt (2 sườn ruộng Đông & Tây)
  { id: 'l_11_golden_rice_clump', x: -5.85, z: 2.45, yOffset: 0.02, ry: 0.3, height: 0.98 },
  { id: 'l_12_green_seedling_bed', x: 6.45, z: 1.15, yOffset: 0.02, ry: -0.25, height: 0.84 },
  { id: 'l_13_tied_straw_sheaf', x: -4.95, z: 3.35, yOffset: 0.02, ry: 0.4, height: 0.92 },
  { id: 'l_14_mushroom_haystack', x: -6.85, z: 3.85, yOffset: 0.02, ry: 0.25, height: 1.38 },
  { id: 'l_15_straw_scarecrow', x: -5.65, z: 4.3, yOffset: 0.02, ry: 0.28, height: 1.48 },
  { id: 'l_16_bamboo_shoulder_pole', x: -4.45, z: 4.15, yOffset: 0.02, ry: 0.55, height: 0.86 },
  { id: 'l_43_grain_wheelbarrow', x: 6.15, z: 3.1, yOffset: 0.02, ry: -0.45, height: 0.96 },
  { id: 'l_27_field_watchtower', x: 7.45, z: 4.35, yOffset: 0.02, ry: -0.45, height: 1.72 },
  { id: 'l_09_golden_slope_grass', x: 5.55, z: 2.35, yOffset: 0.02, ry: -0.2, height: 0.92 },

  // Cụm 5: Bìa Rừng Ngân Hạnh–Hồng Phong & Vườn Rau (tạo khung viền)
  { id: 'l_01_ginkgo_tree', x: -8.35, z: -1.65, yOffset: 0.0, ry: 0.2, height: 2.45 },
  { id: 'l_47_fallen_ginkgo_leaves', x: -7.45, z: -0.85, yOffset: 0.02, ry: 0.3, height: 0.95, mode: 'ground-flat' },
  { id: 'l_02_autumn_maple_tree', x: 8.25, z: -3.25, yOffset: 0.0, ry: -0.25, height: 2.35 },
  { id: 'l_03_persimmon_tree', x: -7.95, z: 5.15, yOffset: 0.0, ry: 0.3, height: 2.25 },
  { id: 'l_04_rock_pine_tree', x: 7.85, z: 1.75, yOffset: 0.0, ry: -0.3, height: 1.95 },
  { id: 'l_05_tall_bamboo_clump', x: 7.55, z: -4.85, yOffset: 0.0, ry: -0.2, height: 2.45 },
  { id: 'l_10_stump_mushrooms', x: -7.4, z: 2.1, yOffset: 0.02, ry: 0.4, height: 0.85 },
  { id: 'l_48_hollow_moss_log', x: -6.95, z: 1.15, yOffset: 0.02, ry: 0.5, height: 0.82 },
  { id: 'l_17_pumpkin_patch', x: -3.95, z: 2.25, yOffset: 0.02, ry: 0.3, height: 0.78 },
  { id: 'l_18_cabbage_row', x: 6.65, z: -0.45, yOffset: 0.02, ry: -0.35, height: 0.82 },

  // Cụm 6: Quảng Trường Đường Làng & Dẫn Hướng (tách l_25 & l_44 khỏi ram cầu & xe hươu!)
  { id: 'l_25_cobble_patio_cluster', x: -4.3, z: -0.35, yOffset: 0.02, ry: 0.45, height: 1.0, mode: 'ground-flat' },
  { id: 'l_44_trail_stepping_stones', x: -1.45, z: 5.25, yOffset: 0.02, ry: 0.25, height: 0.95, mode: 'ground-flat' },
  { id: 'l_46_wooden_signpost', x: -1.85, z: 2.45, yOffset: 0.02, ry: 0.35, height: 1.12 },
  { id: 'l_34_stone_flour_mill', x: -2.45, z: 3.35, yOffset: 0.02, ry: 0.4, height: 0.76 },
  { id: 'l_35_drying_bamboo_tray', x: -2.25, z: 4.35, yOffset: 0.03, ry: 0.2, height: 0.74 },
  { id: 'l_37_spotted_deer_cart', x: 7.05, z: 3.35, yOffset: 0.02, ry: -0.45, height: 0.92 },
];

const SKY_PLACEMENTS: WorldPopUpPlacement[] = [
  // Cụm 1: Thềm Cẩm Thạch Khuê Văn Đài (Đảo Chủ [4.05, -1.45], y = +0.46)
  { id: 's_06_marble_carved_stairs', x: 3.35, z: -0.15, yOffset: -0.02, ry: -0.38, height: 1.08 },
  { id: 's_21_vermilion_balustrade', x: 5.35, z: -0.25, yOffset: 0.0, ry: -0.38, height: 0.88 },
  { id: 's_23_cloud_incense_censer', x: 2.65, z: -1.15, yOffset: 0.02, ry: -0.3, height: 0.92 },
  { id: 's_24_cloud_carved_stele', x: 5.85, z: -1.35, yOffset: 0.02, ry: -0.45, height: 1.12 },
  { id: 's_25_sky_tier_lantern', x: 2.25, z: -0.45, yOffset: 0.02, ry: -0.25, height: 1.12 },
  { id: 's_26_brush_stand_rack', x: 4.95, z: 0.35, yOffset: 0.02, ry: -0.35, height: 0.84 },
  { id: 's_27_duanxi_inkstone', x: 4.35, z: 0.45, yOffset: 0.02, ry: -0.2, height: 0.56 },
  { id: 's_28_gilded_inkstick', x: 4.65, z: 0.55, yOffset: 0.02, ry: -0.35, height: 0.5 },
  { id: 's_29_xuan_paper_scroll', x: 3.75, z: 0.45, yOffset: 0.02, ry: -0.3, height: 0.6 },
  { id: 's_30_jade_bamboo_weight', x: 3.35, z: 0.55, yOffset: 0.02, ry: -0.4, height: 0.46 },
  { id: 's_31_lotus_finial_seal', x: 2.95, z: 0.35, yOffset: 0.02, ry: -0.25, height: 0.6 },
  { id: 's_49_jade_gourd_tassel', x: 5.55, z: -0.85, yOffset: 0.02, ry: -0.3, height: 0.7 },
  { id: 's_39_bronze_wind_chime', x: 5.95, z: -2.15, yOffset: 0.08, ry: -0.4, height: 0.84 },
  { id: 's_40_kui_star_halo', x: 2.35, z: -2.45, yOffset: 0.75, ry: -0.2, height: 0.86, animated: true },

  // Cụm 2: Đình Lục Giác & Vườn Đào Tiên (Đảo Tây-Giữa [-5.4, -0.8], y = +0.18)
  { id: 's_19_hex_tea_gazebo', x: -6.55, z: -1.95, yOffset: 0.02, ry: 0.42, height: 1.68 },
  { id: 's_09_peach_blossom_tree', x: -7.1, z: -0.45, yOffset: 0.02, ry: 0.3, height: 2.25 },
  { id: 's_16_white_plum_pot', x: -4.15, z: -1.25, yOffset: 0.02, ry: 0.35, height: 0.92 },
  { id: 's_13_jade_orchid_spray', x: -6.95, z: 0.55, yOffset: 0.02, ry: 0.45, height: 0.88 },
  { id: 's_32_guqin_stone_table', x: -4.95, z: -2.05, yOffset: 0.02, ry: 0.38, height: 0.76 },
  { id: 's_33_marble_go_board', x: -4.25, z: -0.15, yOffset: 0.02, ry: 0.3, height: 0.66 },
  { id: 's_34_jade_tea_tray', x: -5.85, z: 0.35, yOffset: 0.02, ry: 0.4, height: 0.62 },
  { id: 's_50_landscape_folding_fan', x: -4.85, z: 0.75, yOffset: 0.02, ry: 0.25, height: 0.68 },

  // Cụm 3: Đảo Đèn Tâm Hỏa Trung Tâm & Bậc Mây (x = 0.0, z = 0.2, y = 0.0)
  { id: 's_10_cliff_cloud_pine', x: -1.25, z: -0.45, yOffset: 0.02, ry: 0.25, height: 1.48 },
  { id: 's_11_white_jade_bamboo', x: 1.2, z: -0.4, yOffset: 0.02, ry: -0.2, height: 1.68 },
  { id: 's_14_lingzhi_mushrooms', x: -0.85, z: 0.85, yOffset: 0.02, ry: 0.2, height: 0.74 },
  { id: 's_15_star_moss_cushion', x: 0.95, z: 0.75, yOffset: 0.01, ry: -0.3, height: 0.85, mode: 'ground-flat' },
  { id: 's_12_cloud_lotus_gold', x: 0.65, z: 1.15, yOffset: 0.02, ry: 0.15, height: 0.72 },
  { id: 's_22_curved_stone_bridge', x: -2.75, z: -0.15, yOffset: 0.02, ry: 0.35, height: 1.18 },

  // Cụm 4: Rặng Núi Đá Ngọc, Đảo Đông-Nam & Cảnh Viễn Cảnh
  { id: 's_02_jade_mountain_peak', x: 7.45, z: -4.65, yOffset: -0.45, ry: -0.25, height: 2.55 },
  { id: 's_01_faceted_jade_island', x: -7.75, z: -4.35, yOffset: -0.3, ry: 0.3, height: 1.85 },
  { id: 's_03_floating_rock_pillar', x: 6.95, z: 1.95, yOffset: -0.25, ry: -0.3, height: 1.45 },
  { id: 's_18_khue_van_mini_tower', x: 5.55, z: 2.45, yOffset: 0.02, ry: -0.35, height: 1.65 },
  { id: 's_07_taihu_scholar_rock', x: 4.55, z: 2.85, yOffset: 0.02, ry: -0.25, height: 1.18 },
  { id: 's_04_emerald_crystals', x: 6.25, z: 3.15, yOffset: 0.02, ry: -0.2, height: 1.02 },
  { id: 's_43_jade_mist_whorl', x: 4.85, z: 3.55, yOffset: 0.02, ry: -0.3, height: 0.88 },
  { id: 's_08_drifting_marble_orb', x: 7.15, z: -1.45, yOffset: 0.35, ry: 0.2, height: 0.86, animated: true },

  // Cụm 5: Không Phận Gió, Mây & Tinh Tú
  { id: 's_35_peach_fluffy_cloud', x: -4.15, z: 3.45, yOffset: -0.15, ry: 0.2, height: 1.15 },
  { id: 's_36_golden_scroll_cloud', x: 1.15, z: -4.45, yOffset: 0.35, ry: 0.1, height: 1.15 },
  { id: 's_37_kongming_sky_lantern', x: -1.85, z: -3.25, yOffset: 0.55, ry: 0.15, height: 0.92, animated: true },
  { id: 's_38_jade_wind_ribbon', x: -2.45, z: 1.85, yOffset: 0.32, ry: 0.35, height: 1.05 },
  { id: 's_17_petal_breeze_trail', x: -3.25, z: 1.15, yOffset: 0.12, ry: 0.4, height: 1.1, mode: 'ground-flat' },
  { id: 's_41_shooting_star_gem', x: -5.95, z: -4.35, yOffset: 0.55, ry: 0.25, height: 0.95, animated: true },
  { id: 's_42_crescent_halo_ring', x: 6.85, z: -3.25, yOffset: 0.85, ry: -0.2, height: 1.15 },
  { id: 's_44_white_crane_soaring', x: -2.05, z: -3.35, yOffset: 0.55, ry: 0.35, height: 1.05, animated: true },
  { id: 's_46_ink_swallow_trio', x: 2.35, z: 1.75, yOffset: 0.65, ry: -0.25, height: 0.95, animated: true },
  { id: 's_48_armillary_sphere_cloud', x: 4.55, z: 1.95, yOffset: 0.02, ry: -0.2, height: 0.96 },

  // Cụm 6: Cổng Tam Quan Mây & Bãi Đáp Bạch Hạc (Đảo Nam mở rộng [0.0, 4.8], y = -0.22)
  { id: 's_20_cloud_tam_quan_gate', x: -1.65, z: 3.55, yOffset: 0.02, ry: 0.28, height: 1.55 },
  { id: 's_05_rounded_cloud_stones', x: 0.0, z: 3.1, yOffset: 0.01, ry: 0.1, height: 0.92, mode: 'ground-flat' },
  { id: 's_47_jade_rabbit_scroll', x: 1.55, z: 3.95, yOffset: 0.02, ry: -0.3, height: 0.82 },
  { id: 's_45_resting_young_crane', x: -1.55, z: 5.15, yOffset: 0.02, ry: 0.35, height: 0.84 },
];

const PLACEMENTS_BY_REALM: Record<RealmId, WorldPopUpPlacement[]> = {
  water: WATER_PLACEMENTS,
  land: LAND_PLACEMENTS,
  sky: SKY_PLACEMENTS,
};

export interface RealmWorldArtifactLayer {
  group: THREE.Group;
  placedIds: string[];
  animate: (timeSec: number) => void;
}

export function getRealmWorldArtifactIds(realm: RealmId): string[] {
  return (PLACEMENTS_BY_REALM[realm] ?? []).map((p) => p.id);
}

/**
 * Đặt ĐỦ 50 VẬT PHẨM KHÁC NHAU lên bản đồ mỗi cõi dưới dạng Sách Bật Nổi 2.5D cắt từ ảnh Gemini,
 * tụ theo 6 Cụm Câu Chuyện và gộp về ~3 draw calls tĩnh + vài con vật động.
 */
export function buildRealmWorldArtifactLayer(
  realm: RealmId,
  getSurfaceY: (x: number, z: number) => number
): RealmWorldArtifactLayer {
  return buildBatchedPopUpWorldLayer(realm, PLACEMENTS_BY_REALM[realm], getSurfaceY, {
    seamless: realm === 'water',
  });
}
