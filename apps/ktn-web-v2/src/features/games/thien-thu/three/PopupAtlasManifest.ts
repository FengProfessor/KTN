export type PopupAtlasKey = 'radicals' | 'water' | 'land' | 'sky';

export interface PopupSpriteEntry {
  atlas: PopupAtlasKey;
  col: number;
  row: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  aspect: number;
}

export const POPUP_ATLAS_URLS: Record<PopupAtlasKey, string> = {
  radicals: '/games/thien-thu/atlases/radicals_62.webp',
  water: '/games/thien-thu/atlases/world_water_50.webp',
  land: '/games/thien-thu/atlases/world_land_50.webp',
  sky: '/games/thien-thu/atlases/world_sky_50.webp',
};

export const POPUP_RADICAL_ATLAS_ENTRIES: Record<string, PopupSpriteEntry> = {
  "人": {
    "atlas": "radicals",
    "col": 0,
    "row": 0,
    "u0": 0.022949,
    "v0": 0.878906,
    "u1": 0.102051,
    "v1": 0.995117,
    "aspect": 0.6807
  },
  "女": {
    "atlas": "radicals",
    "col": 1,
    "row": 0,
    "u0": 0.155762,
    "v0": 0.878906,
    "u1": 0.219238,
    "v1": 0.995117,
    "aspect": 0.5462
  },
  "子": {
    "atlas": "radicals",
    "col": 2,
    "row": 0,
    "u0": 0.274902,
    "v0": 0.878906,
    "u1": 0.349609,
    "v1": 0.995117,
    "aspect": 0.6429
  },
  "口": {
    "atlas": "radicals",
    "col": 3,
    "row": 0,
    "u0": 0.398926,
    "v0": 0.878906,
    "u1": 0.476074,
    "v1": 0.995117,
    "aspect": 0.6639
  },
  "目": {
    "atlas": "radicals",
    "col": 4,
    "row": 0,
    "u0": 0.520996,
    "v0": 0.878906,
    "u1": 0.603516,
    "v1": 0.995117,
    "aspect": 0.7101
  },
  "耳": {
    "atlas": "radicals",
    "col": 5,
    "row": 0,
    "u0": 0.631836,
    "v0": 0.878906,
    "u1": 0.743164,
    "v1": 0.995117,
    "aspect": 0.958
  },
  "手": {
    "atlas": "radicals",
    "col": 6,
    "row": 0,
    "u0": 0.762695,
    "v0": 0.878906,
    "u1": 0.862305,
    "v1": 0.995117,
    "aspect": 0.8571
  },
  "足": {
    "atlas": "radicals",
    "col": 7,
    "row": 0,
    "u0": 0.884277,
    "v0": 0.878906,
    "u1": 0.990723,
    "v1": 0.995117,
    "aspect": 0.916
  },
  "心": {
    "atlas": "radicals",
    "col": 0,
    "row": 1,
    "u0": 0.018555,
    "v0": 0.753906,
    "u1": 0.106445,
    "v1": 0.870117,
    "aspect": 0.7563
  },
  "肉": {
    "atlas": "radicals",
    "col": 1,
    "row": 1,
    "u0": 0.130859,
    "v0": 0.753906,
    "u1": 0.243652,
    "v1": 0.870117,
    "aspect": 0.9706
  },
  "日": {
    "atlas": "radicals",
    "col": 2,
    "row": 1,
    "u0": 0.266113,
    "v0": 0.753906,
    "u1": 0.358398,
    "v1": 0.870117,
    "aspect": 0.7941
  },
  "月": {
    "atlas": "radicals",
    "col": 3,
    "row": 1,
    "u0": 0.393555,
    "v0": 0.753906,
    "u1": 0.481445,
    "v1": 0.870117,
    "aspect": 0.7563
  },
  "水": {
    "atlas": "radicals",
    "col": 4,
    "row": 1,
    "u0": 0.510742,
    "v0": 0.753906,
    "u1": 0.61377,
    "v1": 0.870117,
    "aspect": 0.8866
  },
  "火": {
    "atlas": "radicals",
    "col": 5,
    "row": 1,
    "u0": 0.646484,
    "v0": 0.753906,
    "u1": 0.728027,
    "v1": 0.870117,
    "aspect": 0.7017
  },
  "木": {
    "atlas": "radicals",
    "col": 6,
    "row": 1,
    "u0": 0.767578,
    "v0": 0.753906,
    "u1": 0.856934,
    "v1": 0.870117,
    "aspect": 0.7689
  },
  "艹": {
    "atlas": "radicals",
    "col": 7,
    "row": 1,
    "u0": 0.88916,
    "v0": 0.753906,
    "u1": 0.98584,
    "v1": 0.870117,
    "aspect": 0.8319
  },
  "山": {
    "atlas": "radicals",
    "col": 0,
    "row": 2,
    "u0": 0.012695,
    "v0": 0.628906,
    "u1": 0.111816,
    "v1": 0.745117,
    "aspect": 0.8529
  },
  "土": {
    "atlas": "radicals",
    "col": 1,
    "row": 2,
    "u0": 0.129883,
    "v0": 0.628906,
    "u1": 0.245117,
    "v1": 0.731445,
    "aspect": 1.1238
  },
  "石": {
    "atlas": "radicals",
    "col": 2,
    "row": 2,
    "u0": 0.26416,
    "v0": 0.628906,
    "u1": 0.36084,
    "v1": 0.745117,
    "aspect": 0.8319
  },
  "雨": {
    "atlas": "radicals",
    "col": 3,
    "row": 2,
    "u0": 0.394043,
    "v0": 0.628906,
    "u1": 0.480957,
    "v1": 0.745117,
    "aspect": 0.7479
  },
  "犬": {
    "atlas": "radicals",
    "col": 4,
    "row": 2,
    "u0": 0.525879,
    "v0": 0.628906,
    "u1": 0.599121,
    "v1": 0.745117,
    "aspect": 0.6303
  },
  "马": {
    "atlas": "radicals",
    "col": 5,
    "row": 2,
    "u0": 0.645508,
    "v0": 0.628906,
    "u1": 0.729004,
    "v1": 0.745117,
    "aspect": 0.7185
  },
  "牛": {
    "atlas": "radicals",
    "col": 6,
    "row": 2,
    "u0": 0.769043,
    "v0": 0.628906,
    "u1": 0.855469,
    "v1": 0.745117,
    "aspect": 0.7437
  },
  "羊": {
    "atlas": "radicals",
    "col": 7,
    "row": 2,
    "u0": 0.894531,
    "v0": 0.628906,
    "u1": 0.980469,
    "v1": 0.745117,
    "aspect": 0.7395
  },
  "鱼": {
    "atlas": "radicals",
    "col": 0,
    "row": 3,
    "u0": 0.026367,
    "v0": 0.503906,
    "u1": 0.098633,
    "v1": 0.620117,
    "aspect": 0.6218
  },
  "鸟": {
    "atlas": "radicals",
    "col": 1,
    "row": 3,
    "u0": 0.150391,
    "v0": 0.503906,
    "u1": 0.224609,
    "v1": 0.620117,
    "aspect": 0.6387
  },
  "虫": {
    "atlas": "radicals",
    "col": 2,
    "row": 3,
    "u0": 0.270996,
    "v0": 0.503906,
    "u1": 0.353516,
    "v1": 0.620117,
    "aspect": 0.7101
  },
  "禾": {
    "atlas": "radicals",
    "col": 3,
    "row": 3,
    "u0": 0.398438,
    "v0": 0.503906,
    "u1": 0.476562,
    "v1": 0.620117,
    "aspect": 0.6723
  },
  "米": {
    "atlas": "radicals",
    "col": 4,
    "row": 3,
    "u0": 0.512695,
    "v0": 0.503906,
    "u1": 0.611816,
    "v1": 0.620117,
    "aspect": 0.8529
  },
  "竹": {
    "atlas": "radicals",
    "col": 5,
    "row": 3,
    "u0": 0.646484,
    "v0": 0.503906,
    "u1": 0.728516,
    "v1": 0.620117,
    "aspect": 0.7059
  },
  "毛": {
    "atlas": "radicals",
    "col": 6,
    "row": 3,
    "u0": 0.763184,
    "v0": 0.503906,
    "u1": 0.861328,
    "v1": 0.620117,
    "aspect": 0.8445
  },
  "宀": {
    "atlas": "radicals",
    "col": 7,
    "row": 3,
    "u0": 0.887207,
    "v0": 0.503906,
    "u1": 0.987793,
    "v1": 0.620117,
    "aspect": 0.8655
  },
  "广": {
    "atlas": "radicals",
    "col": 0,
    "row": 4,
    "u0": 0.016602,
    "v0": 0.378906,
    "u1": 0.108398,
    "v1": 0.495117,
    "aspect": 0.7899
  },
  "门": {
    "atlas": "radicals",
    "col": 1,
    "row": 4,
    "u0": 0.144043,
    "v0": 0.378906,
    "u1": 0.230469,
    "v1": 0.495117,
    "aspect": 0.7437
  },
  "金": {
    "atlas": "radicals",
    "col": 2,
    "row": 4,
    "u0": 0.26416,
    "v0": 0.378906,
    "u1": 0.360352,
    "v1": 0.495117,
    "aspect": 0.8277
  },
  "衣": {
    "atlas": "radicals",
    "col": 3,
    "row": 4,
    "u0": 0.391113,
    "v0": 0.378906,
    "u1": 0.483887,
    "v1": 0.495117,
    "aspect": 0.7983
  },
  "食": {
    "atlas": "radicals",
    "col": 4,
    "row": 4,
    "u0": 0.52002,
    "v0": 0.378906,
    "u1": 0.604492,
    "v1": 0.495117,
    "aspect": 0.7269
  },
  "糸": {
    "atlas": "radicals",
    "col": 5,
    "row": 4,
    "u0": 0.633789,
    "v0": 0.378906,
    "u1": 0.740723,
    "v1": 0.495117,
    "aspect": 0.9202
  },
  "车": {
    "atlas": "radicals",
    "col": 6,
    "row": 4,
    "u0": 0.754883,
    "v0": 0.378906,
    "u1": 0.870117,
    "v1": 0.489258,
    "aspect": 1.0442
  },
  "刀": {
    "atlas": "radicals",
    "col": 7,
    "row": 4,
    "u0": 0.883789,
    "v0": 0.378906,
    "u1": 0.990723,
    "v1": 0.495117,
    "aspect": 0.9202
  },
  "贝": {
    "atlas": "radicals",
    "col": 0,
    "row": 5,
    "u0": 0.004883,
    "v0": 0.253906,
    "u1": 0.120117,
    "v1": 0.358398,
    "aspect": 1.1028
  },
  "丁": {
    "atlas": "radicals",
    "col": 1,
    "row": 5,
    "u0": 0.138184,
    "v0": 0.253906,
    "u1": 0.236816,
    "v1": 0.370117,
    "aspect": 0.8487
  },
  "言": {
    "atlas": "radicals",
    "col": 2,
    "row": 5,
    "u0": 0.254883,
    "v0": 0.253906,
    "u1": 0.370117,
    "v1": 0.364746,
    "aspect": 1.0396
  },
  "辶": {
    "atlas": "radicals",
    "col": 3,
    "row": 5,
    "u0": 0.385742,
    "v0": 0.253906,
    "u1": 0.489258,
    "v1": 0.370117,
    "aspect": 0.8908
  },
  "走": {
    "atlas": "radicals",
    "col": 4,
    "row": 5,
    "u0": 0.517578,
    "v0": 0.253906,
    "u1": 0.607422,
    "v1": 0.370117,
    "aspect": 0.7731
  },
  "彳": {
    "atlas": "radicals",
    "col": 5,
    "row": 5,
    "u0": 0.629883,
    "v0": 0.253906,
    "u1": 0.745117,
    "v1": 0.338867,
    "aspect": 1.3563
  },
  "力": {
    "atlas": "radicals",
    "col": 6,
    "row": 5,
    "u0": 0.760742,
    "v0": 0.253906,
    "u1": 0.86377,
    "v1": 0.370117,
    "aspect": 0.8866
  },
  "攵": {
    "atlas": "radicals",
    "col": 7,
    "row": 5,
    "u0": 0.885742,
    "v0": 0.253906,
    "u1": 0.98877,
    "v1": 0.370117,
    "aspect": 0.8866
  },
  "见": {
    "atlas": "radicals",
    "col": 0,
    "row": 6,
    "u0": 0.010742,
    "v0": 0.128906,
    "u1": 0.114258,
    "v1": 0.245117,
    "aspect": 0.8908
  },
  "又": {
    "atlas": "radicals",
    "col": 1,
    "row": 6,
    "u0": 0.139648,
    "v0": 0.128906,
    "u1": 0.234863,
    "v1": 0.245117,
    "aspect": 0.8193
  },
  "疒": {
    "atlas": "radicals",
    "col": 2,
    "row": 6,
    "u0": 0.262207,
    "v0": 0.128906,
    "u1": 0.362305,
    "v1": 0.245117,
    "aspect": 0.8613
  },
  "示": {
    "atlas": "radicals",
    "col": 3,
    "row": 6,
    "u0": 0.397949,
    "v0": 0.128906,
    "u1": 0.477051,
    "v1": 0.245117,
    "aspect": 0.6807
  },
  "田": {
    "atlas": "radicals",
    "col": 4,
    "row": 6,
    "u0": 0.504883,
    "v0": 0.128906,
    "u1": 0.620117,
    "v1": 0.232422,
    "aspect": 1.1132
  },
  "囗": {
    "atlas": "radicals",
    "col": 5,
    "row": 6,
    "u0": 0.631348,
    "v0": 0.128906,
    "u1": 0.743164,
    "v1": 0.245117,
    "aspect": 0.9622
  },
  "大": {
    "atlas": "radicals",
    "col": 6,
    "row": 6,
    "u0": 0.773926,
    "v0": 0.128906,
    "u1": 0.851074,
    "v1": 0.245117,
    "aspect": 0.6639
  },
  "小": {
    "atlas": "radicals",
    "col": 7,
    "row": 6,
    "u0": 0.879883,
    "v0": 0.128906,
    "u1": 0.995117,
    "v1": 0.237793,
    "aspect": 1.0583
  },
  "玉": {
    "atlas": "radicals",
    "col": 0,
    "row": 7,
    "u0": 0.011719,
    "v0": 0.003906,
    "u1": 0.113281,
    "v1": 0.120117,
    "aspect": 0.8739
  },
  "白": {
    "atlas": "radicals",
    "col": 1,
    "row": 7,
    "u0": 0.14502,
    "v0": 0.003906,
    "u1": 0.229492,
    "v1": 0.120117,
    "aspect": 0.7269
  },
  "穴": {
    "atlas": "radicals",
    "col": 2,
    "row": 7,
    "u0": 0.265625,
    "v0": 0.003906,
    "u1": 0.358887,
    "v1": 0.120117,
    "aspect": 0.8025
  },
  "冫": {
    "atlas": "radicals",
    "col": 3,
    "row": 7,
    "u0": 0.393066,
    "v0": 0.003906,
    "u1": 0.481934,
    "v1": 0.120117,
    "aspect": 0.7647
  },
  "阜": {
    "atlas": "radicals",
    "col": 4,
    "row": 7,
    "u0": 0.520996,
    "v0": 0.003906,
    "u1": 0.603516,
    "v1": 0.120117,
    "aspect": 0.7101
  },
  "邑": {
    "atlas": "radicals",
    "col": 5,
    "row": 7,
    "u0": 0.63916,
    "v0": 0.003906,
    "u1": 0.735352,
    "v1": 0.120117,
    "aspect": 0.8277
  }
};

export const POPUP_WORLD_ATLAS_ENTRIES: Record<string, PopupSpriteEntry> = {
  "w_01_lotus_leaf_mature": {
    "atlas": "water",
    "col": 0,
    "row": 0,
    "u0": 0.004883,
    "v0": 0.878906,
    "u1": 0.120117,
    "v1": 0.953125,
    "aspect": 1.5526
  },
  "w_02_lotus_leaf_funnel": {
    "atlas": "water",
    "col": 1,
    "row": 0,
    "u0": 0.140137,
    "v0": 0.878906,
    "u1": 0.234375,
    "v1": 0.995117,
    "aspect": 0.8109
  },
  "w_03_lotus_leaf_notch": {
    "atlas": "water",
    "col": 2,
    "row": 0,
    "u0": 0.254883,
    "v0": 0.878906,
    "u1": 0.370117,
    "v1": 0.952637,
    "aspect": 1.5629
  },
  "w_04_waterlily_heart_leaf": {
    "atlas": "water",
    "col": 3,
    "row": 0,
    "u0": 0.379883,
    "v0": 0.878906,
    "u1": 0.495117,
    "v1": 0.95459,
    "aspect": 1.5226
  },
  "w_05_duckweed_mat": {
    "atlas": "water",
    "col": 4,
    "row": 0,
    "u0": 0.504883,
    "v0": 0.878906,
    "u1": 0.620117,
    "v1": 0.949707,
    "aspect": 1.6276
  },
  "w_06_water_hyacinth": {
    "atlas": "water",
    "col": 5,
    "row": 0,
    "u0": 0.629883,
    "v0": 0.878906,
    "u1": 0.745117,
    "v1": 0.967285,
    "aspect": 1.3039
  },
  "w_07_reed_plumes": {
    "atlas": "water",
    "col": 6,
    "row": 0,
    "u0": 0.763184,
    "v0": 0.878906,
    "u1": 0.861816,
    "v1": 0.995117,
    "aspect": 0.8487
  },
  "w_08_cattail_reeds": {
    "atlas": "water",
    "col": 7,
    "row": 0,
    "u0": 0.893066,
    "v0": 0.878906,
    "u1": 0.981445,
    "v1": 0.995117,
    "aspect": 0.7605
  },
  "w_09_bank_bamboo": {
    "atlas": "water",
    "col": 0,
    "row": 1,
    "u0": 0.013672,
    "v0": 0.753906,
    "u1": 0.11084,
    "v1": 0.870117,
    "aspect": 0.8361
  },
  "w_10_hornwort_cluster": {
    "atlas": "water",
    "col": 1,
    "row": 1,
    "u0": 0.135742,
    "v0": 0.753906,
    "u1": 0.23877,
    "v1": 0.870117,
    "aspect": 0.8866
  },
  "w_11_lotus_bud_pink": {
    "atlas": "water",
    "col": 2,
    "row": 1,
    "u0": 0.254883,
    "v0": 0.753906,
    "u1": 0.370117,
    "v1": 0.865723,
    "aspect": 1.0306
  },
  "w_12_lotus_half_bloom": {
    "atlas": "water",
    "col": 3,
    "row": 1,
    "u0": 0.379883,
    "v0": 0.753906,
    "u1": 0.495117,
    "v1": 0.835938,
    "aspect": 1.4048
  },
  "w_13_lotus_full_bloom": {
    "atlas": "water",
    "col": 4,
    "row": 1,
    "u0": 0.504883,
    "v0": 0.753906,
    "u1": 0.620117,
    "v1": 0.838379,
    "aspect": 1.3642
  },
  "w_14_lotus_seed_pod": {
    "atlas": "water",
    "col": 5,
    "row": 1,
    "u0": 0.633301,
    "v0": 0.753906,
    "u1": 0.741211,
    "v1": 0.870117,
    "aspect": 0.9286
  },
  "w_15_white_lotus": {
    "atlas": "water",
    "col": 6,
    "row": 1,
    "u0": 0.754883,
    "v0": 0.753906,
    "u1": 0.870117,
    "v1": 0.833008,
    "aspect": 1.4568
  },
  "w_16_purple_night_lily": {
    "atlas": "water",
    "col": 7,
    "row": 1,
    "u0": 0.879883,
    "v0": 0.753906,
    "u1": 0.995117,
    "v1": 0.843262,
    "aspect": 1.2896
  },
  "w_17_sunny_yellow_lily": {
    "atlas": "water",
    "col": 0,
    "row": 2,
    "u0": 0.004883,
    "v0": 0.628906,
    "u1": 0.120117,
    "v1": 0.713867,
    "aspect": 1.3563
  },
  "w_18_drifting_petals": {
    "atlas": "water",
    "col": 1,
    "row": 2,
    "u0": 0.129883,
    "v0": 0.628906,
    "u1": 0.245117,
    "v1": 0.703613,
    "aspect": 1.5425
  },
  "w_19_koi_kohaku": {
    "atlas": "water",
    "col": 2,
    "row": 2,
    "u0": 0.254883,
    "v0": 0.628906,
    "u1": 0.370117,
    "v1": 0.736328,
    "aspect": 1.0727
  },
  "w_20_koi_yamabuki": {
    "atlas": "water",
    "col": 3,
    "row": 2,
    "u0": 0.379883,
    "v0": 0.628906,
    "u1": 0.495117,
    "v1": 0.731445,
    "aspect": 1.1238
  },
  "w_21_minnow_trio": {
    "atlas": "water",
    "col": 4,
    "row": 2,
    "u0": 0.504883,
    "v0": 0.628906,
    "u1": 0.620117,
    "v1": 0.70752,
    "aspect": 1.4658
  },
  "w_22_pond_turtle": {
    "atlas": "water",
    "col": 5,
    "row": 2,
    "u0": 0.629883,
    "v0": 0.628906,
    "u1": 0.745117,
    "v1": 0.699219,
    "aspect": 1.6389
  },
  "w_23_snail_crab_pebble": {
    "atlas": "water",
    "col": 6,
    "row": 2,
    "u0": 0.754883,
    "v0": 0.628906,
    "u1": 0.870117,
    "v1": 0.692871,
    "aspect": 1.8015
  },
  "w_24_frog_on_pad": {
    "atlas": "water",
    "col": 7,
    "row": 2,
    "u0": 0.879883,
    "v0": 0.628906,
    "u1": 0.995117,
    "v1": 0.724121,
    "aspect": 1.2103
  },
  "w_25_dragonfly_reed": {
    "atlas": "water",
    "col": 0,
    "row": 3,
    "u0": 0.008301,
    "v0": 0.503906,
    "u1": 0.116699,
    "v1": 0.620117,
    "aspect": 0.9328
  },
  "w_26_pond_duck": {
    "atlas": "water",
    "col": 1,
    "row": 3,
    "u0": 0.129883,
    "v0": 0.503906,
    "u1": 0.245117,
    "v1": 0.586914,
    "aspect": 1.3882
  },
  "w_27_stilt_house_pavilion": {
    "atlas": "water",
    "col": 2,
    "row": 3,
    "u0": 0.254883,
    "v0": 0.503906,
    "u1": 0.370117,
    "v1": 0.617676,
    "aspect": 1.0129
  },
  "w_28_wooden_pier": {
    "atlas": "water",
    "col": 3,
    "row": 3,
    "u0": 0.379883,
    "v0": 0.503906,
    "u1": 0.495117,
    "v1": 0.581543,
    "aspect": 1.4843
  },
  "w_29_mooring_bollard": {
    "atlas": "water",
    "col": 4,
    "row": 3,
    "u0": 0.521973,
    "v0": 0.503906,
    "u1": 0.602539,
    "v1": 0.620117,
    "aspect": 0.6933
  },
  "w_30_moored_skiff": {
    "atlas": "water",
    "col": 5,
    "row": 3,
    "u0": 0.629883,
    "v0": 0.503906,
    "u1": 0.745117,
    "v1": 0.576172,
    "aspect": 1.5946
  },
  "w_31_bamboo_footbridge": {
    "atlas": "water",
    "col": 6,
    "row": 3,
    "u0": 0.754883,
    "v0": 0.503906,
    "u1": 0.870117,
    "v1": 0.584961,
    "aspect": 1.4217
  },
  "w_32_heart_lamp_tower": {
    "atlas": "water",
    "col": 7,
    "row": 3,
    "u0": 0.887207,
    "v0": 0.503906,
    "u1": 0.987305,
    "v1": 0.620117,
    "aspect": 0.8613
  },
  "w_33_moss_stone_lantern": {
    "atlas": "water",
    "col": 0,
    "row": 4,
    "u0": 0.029785,
    "v0": 0.378906,
    "u1": 0.095215,
    "v1": 0.495117,
    "aspect": 0.563
  },
  "w_34_jetty_arch_gate": {
    "atlas": "water",
    "col": 1,
    "row": 4,
    "u0": 0.142578,
    "v0": 0.378906,
    "u1": 0.232422,
    "v1": 0.495117,
    "aspect": 0.7731
  },
  "w_35_woven_fish_trap": {
    "atlas": "water",
    "col": 2,
    "row": 4,
    "u0": 0.254883,
    "v0": 0.378906,
    "u1": 0.370117,
    "v1": 0.466309,
    "aspect": 1.3184
  },
  "w_36_conical_fish_scoop": {
    "atlas": "water",
    "col": 3,
    "row": 4,
    "u0": 0.389648,
    "v0": 0.378906,
    "u1": 0.485352,
    "v1": 0.495117,
    "aspect": 0.8235
  },
  "w_37_lotus_wicker_basket": {
    "atlas": "water",
    "col": 4,
    "row": 4,
    "u0": 0.504883,
    "v0": 0.378906,
    "u1": 0.620117,
    "v1": 0.447754,
    "aspect": 1.6738
  },
  "w_38_jade_rain_jar": {
    "atlas": "water",
    "col": 5,
    "row": 4,
    "u0": 0.629883,
    "v0": 0.378906,
    "u1": 0.745117,
    "v1": 0.477539,
    "aspect": 1.1683
  },
  "w_39_bamboo_punt_pole": {
    "atlas": "water",
    "col": 6,
    "row": 4,
    "u0": 0.754883,
    "v0": 0.378906,
    "u1": 0.870117,
    "v1": 0.444824,
    "aspect": 1.7481
  },
  "w_40_wooden_paddle": {
    "atlas": "water",
    "col": 7,
    "row": 4,
    "u0": 0.879883,
    "v0": 0.378906,
    "u1": 0.995117,
    "v1": 0.449219,
    "aspect": 1.6389
  },
  "w_41_conical_hat_stool": {
    "atlas": "water",
    "col": 0,
    "row": 5,
    "u0": 0.004883,
    "v0": 0.253906,
    "u1": 0.120117,
    "v1": 0.345215,
    "aspect": 1.262
  },
  "w_42_wooden_wash_tub": {
    "atlas": "water",
    "col": 1,
    "row": 5,
    "u0": 0.129883,
    "v0": 0.253906,
    "u1": 0.245117,
    "v1": 0.334961,
    "aspect": 1.4217
  },
  "w_43_pink_lotus_lantern": {
    "atlas": "water",
    "col": 2,
    "row": 5,
    "u0": 0.254883,
    "v0": 0.253906,
    "u1": 0.370117,
    "v1": 0.337891,
    "aspect": 1.3721
  },
  "w_44_square_wood_lantern": {
    "atlas": "water",
    "col": 3,
    "row": 5,
    "u0": 0.383789,
    "v0": 0.253906,
    "u1": 0.490723,
    "v1": 0.370117,
    "aspect": 0.9202
  },
  "w_45_oval_hanging_lantern": {
    "atlas": "water",
    "col": 4,
    "row": 5,
    "u0": 0.529785,
    "v0": 0.253906,
    "u1": 0.595215,
    "v1": 0.370117,
    "aspect": 0.563
  },
  "w_46_two_tone_moss_rock": {
    "atlas": "water",
    "col": 5,
    "row": 5,
    "u0": 0.629883,
    "v0": 0.253906,
    "u1": 0.745117,
    "v1": 0.328125,
    "aspect": 1.5526
  },
  "w_47_zen_pebble_stack": {
    "atlas": "water",
    "col": 6,
    "row": 5,
    "u0": 0.754883,
    "v0": 0.253906,
    "u1": 0.870117,
    "v1": 0.35498,
    "aspect": 1.1401
  },
  "w_48_white_sandbar_pebbles": {
    "atlas": "water",
    "col": 7,
    "row": 5,
    "u0": 0.879883,
    "v0": 0.253906,
    "u1": 0.995117,
    "v1": 0.319824,
    "aspect": 1.7481
  },
  "w_49_shells_sand_star": {
    "atlas": "water",
    "col": 0,
    "row": 6,
    "u0": 0.004883,
    "v0": 0.128906,
    "u1": 0.120117,
    "v1": 0.206055,
    "aspect": 1.4937
  },
  "w_50_potted_mini_lotus": {
    "atlas": "water",
    "col": 1,
    "row": 6,
    "u0": 0.129883,
    "v0": 0.128906,
    "u1": 0.245117,
    "v1": 0.231934,
    "aspect": 1.1185
  },
  "l_01_ginkgo_tree": {
    "atlas": "land",
    "col": 0,
    "row": 0,
    "u0": 0.012207,
    "v0": 0.87793,
    "u1": 0.112793,
    "v1": 0.996094,
    "aspect": 0.8512
  },
  "l_02_autumn_maple_tree": {
    "atlas": "land",
    "col": 1,
    "row": 0,
    "u0": 0.128906,
    "v0": 0.87793,
    "u1": 0.246094,
    "v1": 0.995605,
    "aspect": 0.9959
  },
  "l_03_persimmon_tree": {
    "atlas": "land",
    "col": 2,
    "row": 0,
    "u0": 0.258301,
    "v0": 0.87793,
    "u1": 0.366211,
    "v1": 0.996094,
    "aspect": 0.9132
  },
  "l_04_rock_pine_tree": {
    "atlas": "land",
    "col": 3,
    "row": 0,
    "u0": 0.378906,
    "v0": 0.87793,
    "u1": 0.496094,
    "v1": 0.992676,
    "aspect": 1.0213
  },
  "l_05_tall_bamboo_clump": {
    "atlas": "land",
    "col": 4,
    "row": 0,
    "u0": 0.51709,
    "v0": 0.87793,
    "u1": 0.607422,
    "v1": 0.996094,
    "aspect": 0.7645
  },
  "l_06_chrysanthemum_bush": {
    "atlas": "land",
    "col": 5,
    "row": 0,
    "u0": 0.628906,
    "v0": 0.87793,
    "u1": 0.746094,
    "v1": 0.974609,
    "aspect": 1.2121
  },
  "l_07_hydrangea_clump": {
    "atlas": "land",
    "col": 6,
    "row": 0,
    "u0": 0.753906,
    "v0": 0.87793,
    "u1": 0.871094,
    "v1": 0.976074,
    "aspect": 1.194
  },
  "l_08_creek_ferns": {
    "atlas": "land",
    "col": 7,
    "row": 0,
    "u0": 0.878906,
    "v0": 0.87793,
    "u1": 0.996094,
    "v1": 0.96582,
    "aspect": 1.3333
  },
  "l_09_golden_slope_grass": {
    "atlas": "land",
    "col": 0,
    "row": 1,
    "u0": 0.003906,
    "v0": 0.75293,
    "u1": 0.121094,
    "v1": 0.862305,
    "aspect": 1.0714
  },
  "l_10_stump_mushrooms": {
    "atlas": "land",
    "col": 1,
    "row": 1,
    "u0": 0.128906,
    "v0": 0.75293,
    "u1": 0.246094,
    "v1": 0.834473,
    "aspect": 1.4371
  },
  "l_11_golden_rice_clump": {
    "atlas": "land",
    "col": 2,
    "row": 1,
    "u0": 0.253906,
    "v0": 0.75293,
    "u1": 0.371094,
    "v1": 0.852539,
    "aspect": 1.1765
  },
  "l_12_green_seedling_bed": {
    "atlas": "land",
    "col": 3,
    "row": 1,
    "u0": 0.378906,
    "v0": 0.75293,
    "u1": 0.496094,
    "v1": 0.834473,
    "aspect": 1.4371
  },
  "l_13_tied_straw_sheaf": {
    "atlas": "land",
    "col": 4,
    "row": 1,
    "u0": 0.518555,
    "v0": 0.75293,
    "u1": 0.606445,
    "v1": 0.871094,
    "aspect": 0.7438
  },
  "l_14_mushroom_haystack": {
    "atlas": "land",
    "col": 5,
    "row": 1,
    "u0": 0.628906,
    "v0": 0.75293,
    "u1": 0.746094,
    "v1": 0.84668,
    "aspect": 1.25
  },
  "l_15_straw_scarecrow": {
    "atlas": "land",
    "col": 6,
    "row": 1,
    "u0": 0.76416,
    "v0": 0.75293,
    "u1": 0.860352,
    "v1": 0.871094,
    "aspect": 0.814
  },
  "l_16_bamboo_shoulder_pole": {
    "atlas": "land",
    "col": 7,
    "row": 1,
    "u0": 0.878906,
    "v0": 0.75293,
    "u1": 0.996094,
    "v1": 0.849609,
    "aspect": 1.2121
  },
  "l_17_pumpkin_patch": {
    "atlas": "land",
    "col": 0,
    "row": 2,
    "u0": 0.003906,
    "v0": 0.62793,
    "u1": 0.121094,
    "v1": 0.697754,
    "aspect": 1.6783
  },
  "l_18_cabbage_row": {
    "atlas": "land",
    "col": 1,
    "row": 2,
    "u0": 0.128906,
    "v0": 0.62793,
    "u1": 0.246094,
    "v1": 0.695801,
    "aspect": 1.7266
  },
  "l_19_bamboo_aqueduct": {
    "atlas": "land",
    "col": 2,
    "row": 2,
    "u0": 0.253906,
    "v0": 0.62793,
    "u1": 0.371094,
    "v1": 0.700195,
    "aspect": 1.6216
  },
  "l_20_kitchen_cottage_mini": {
    "atlas": "land",
    "col": 3,
    "row": 2,
    "u0": 0.378906,
    "v0": 0.62793,
    "u1": 0.496094,
    "v1": 0.724609,
    "aspect": 1.2121
  },
  "l_21_timber_arch_bridge": {
    "atlas": "land",
    "col": 4,
    "row": 2,
    "u0": 0.503906,
    "v0": 0.62793,
    "u1": 0.621094,
    "v1": 0.70459,
    "aspect": 1.5287
  },
  "l_22_bamboo_waterwheel": {
    "atlas": "land",
    "col": 5,
    "row": 2,
    "u0": 0.633301,
    "v0": 0.62793,
    "u1": 0.741699,
    "v1": 0.746094,
    "aspect": 0.9174
  },
  "l_23_stone_village_well": {
    "atlas": "land",
    "col": 6,
    "row": 2,
    "u0": 0.753906,
    "v0": 0.62793,
    "u1": 0.871094,
    "v1": 0.742676,
    "aspect": 1.0213
  },
  "l_24_wooden_yard_fence": {
    "atlas": "land",
    "col": 7,
    "row": 2,
    "u0": 0.878906,
    "v0": 0.62793,
    "u1": 0.996094,
    "v1": 0.715332,
    "aspect": 1.3408
  },
  "l_25_cobble_patio_cluster": {
    "atlas": "land",
    "col": 0,
    "row": 3,
    "u0": 0.003906,
    "v0": 0.50293,
    "u1": 0.121094,
    "v1": 0.568848,
    "aspect": 1.7778
  },
  "l_26_bamboo_garden_arch": {
    "atlas": "land",
    "col": 1,
    "row": 3,
    "u0": 0.128906,
    "v0": 0.50293,
    "u1": 0.246094,
    "v1": 0.614746,
    "aspect": 1.048
  },
  "l_27_field_watchtower": {
    "atlas": "land",
    "col": 2,
    "row": 3,
    "u0": 0.257324,
    "v0": 0.50293,
    "u1": 0.367188,
    "v1": 0.621094,
    "aspect": 0.9298
  },
  "l_28_double_clay_stove": {
    "atlas": "land",
    "col": 3,
    "row": 3,
    "u0": 0.378906,
    "v0": 0.50293,
    "u1": 0.496094,
    "v1": 0.614746,
    "aspect": 1.048
  },
  "l_29_simmering_clay_pot": {
    "atlas": "land",
    "col": 4,
    "row": 3,
    "u0": 0.512695,
    "v0": 0.50293,
    "u1": 0.612305,
    "v1": 0.621094,
    "aspect": 0.843
  },
  "l_30_brown_glazed_jar": {
    "atlas": "land",
    "col": 5,
    "row": 3,
    "u0": 0.628906,
    "v0": 0.50293,
    "u1": 0.746094,
    "v1": 0.609863,
    "aspect": 1.0959
  },
  "l_31_narrow_neck_amphora": {
    "atlas": "land",
    "col": 6,
    "row": 3,
    "u0": 0.753906,
    "v0": 0.50293,
    "u1": 0.871094,
    "v1": 0.616699,
    "aspect": 1.03
  },
  "l_32_stacked_firewood": {
    "atlas": "land",
    "col": 7,
    "row": 3,
    "u0": 0.878906,
    "v0": 0.50293,
    "u1": 0.996094,
    "v1": 0.589844,
    "aspect": 1.3483
  },
  "l_33_chopping_block_axe": {
    "atlas": "land",
    "col": 0,
    "row": 4,
    "u0": 0.003906,
    "v0": 0.37793,
    "u1": 0.121094,
    "v1": 0.473145,
    "aspect": 1.2308
  },
  "l_34_stone_flour_mill": {
    "atlas": "land",
    "col": 1,
    "row": 4,
    "u0": 0.128906,
    "v0": 0.37793,
    "u1": 0.246094,
    "v1": 0.457031,
    "aspect": 1.4815
  },
  "l_35_drying_bamboo_tray": {
    "atlas": "land",
    "col": 2,
    "row": 4,
    "u0": 0.253906,
    "v0": 0.37793,
    "u1": 0.371094,
    "v1": 0.448242,
    "aspect": 1.6667
  },
  "l_36_post_courtyard_lamp": {
    "atlas": "land",
    "col": 3,
    "row": 4,
    "u0": 0.395508,
    "v0": 0.37793,
    "u1": 0.479004,
    "v1": 0.496094,
    "aspect": 0.7066
  },
  "l_37_spotted_deer_cart": {
    "atlas": "land",
    "col": 4,
    "row": 4,
    "u0": 0.503906,
    "v0": 0.37793,
    "u1": 0.621094,
    "v1": 0.459473,
    "aspect": 1.4371
  },
  "l_38_hen_and_chicks": {
    "atlas": "land",
    "col": 5,
    "row": 4,
    "u0": 0.628906,
    "v0": 0.37793,
    "u1": 0.746094,
    "v1": 0.473633,
    "aspect": 1.2245
  },
  "l_39_sleeping_tabby_cat": {
    "atlas": "land",
    "col": 6,
    "row": 4,
    "u0": 0.753906,
    "v0": 0.37793,
    "u1": 0.871094,
    "v1": 0.452637,
    "aspect": 1.5686
  },
  "l_40_autumn_butterflies": {
    "atlas": "land",
    "col": 7,
    "row": 4,
    "u0": 0.878906,
    "v0": 0.37793,
    "u1": 0.996094,
    "v1": 0.488281,
    "aspect": 1.0619
  },
  "l_41_sparrow_on_post": {
    "atlas": "land",
    "col": 0,
    "row": 5,
    "u0": 0.008789,
    "v0": 0.25293,
    "u1": 0.115723,
    "v1": 0.371094,
    "aspect": 0.905
  },
  "l_42_silver_creek_fish": {
    "atlas": "land",
    "col": 1,
    "row": 5,
    "u0": 0.128906,
    "v0": 0.25293,
    "u1": 0.246094,
    "v1": 0.349121,
    "aspect": 1.2183
  },
  "l_43_grain_wheelbarrow": {
    "atlas": "land",
    "col": 2,
    "row": 5,
    "u0": 0.253906,
    "v0": 0.25293,
    "u1": 0.371094,
    "v1": 0.34375,
    "aspect": 1.2903
  },
  "l_44_trail_stepping_stones": {
    "atlas": "land",
    "col": 3,
    "row": 5,
    "u0": 0.378906,
    "v0": 0.25293,
    "u1": 0.496094,
    "v1": 0.324707,
    "aspect": 1.6327
  },
  "l_45_stream_moss_boulder": {
    "atlas": "land",
    "col": 4,
    "row": 5,
    "u0": 0.503906,
    "v0": 0.25293,
    "u1": 0.621094,
    "v1": 0.338867,
    "aspect": 1.3636
  },
  "l_46_wooden_signpost": {
    "atlas": "land",
    "col": 5,
    "row": 5,
    "u0": 0.641113,
    "v0": 0.25293,
    "u1": 0.733398,
    "v1": 0.371094,
    "aspect": 0.781
  },
  "l_47_fallen_ginkgo_leaves": {
    "atlas": "land",
    "col": 6,
    "row": 5,
    "u0": 0.753906,
    "v0": 0.25293,
    "u1": 0.871094,
    "v1": 0.331543,
    "aspect": 1.4907
  },
  "l_48_hollow_moss_log": {
    "atlas": "land",
    "col": 7,
    "row": 5,
    "u0": 0.878906,
    "v0": 0.25293,
    "u1": 0.996094,
    "v1": 0.337402,
    "aspect": 1.3873
  },
  "l_49_creekbed_pebble_cluster": {
    "atlas": "land",
    "col": 0,
    "row": 6,
    "u0": 0.003906,
    "v0": 0.12793,
    "u1": 0.121094,
    "v1": 0.206055,
    "aspect": 1.5
  },
  "l_50_low_tea_table": {
    "atlas": "land",
    "col": 1,
    "row": 6,
    "u0": 0.128906,
    "v0": 0.12793,
    "u1": 0.246094,
    "v1": 0.208496,
    "aspect": 1.4545
  },
  "s_01_faceted_jade_island": {
    "atlas": "sky",
    "col": 0,
    "row": 0,
    "u0": 0.003906,
    "v0": 0.87793,
    "u1": 0.121094,
    "v1": 0.990723,
    "aspect": 1.039
  },
  "s_02_jade_mountain_peak": {
    "atlas": "sky",
    "col": 1,
    "row": 0,
    "u0": 0.145996,
    "v0": 0.87793,
    "u1": 0.228516,
    "v1": 0.996094,
    "aspect": 0.6983
  },
  "s_03_floating_rock_pillar": {
    "atlas": "sky",
    "col": 2,
    "row": 0,
    "u0": 0.280762,
    "v0": 0.87793,
    "u1": 0.34375,
    "v1": 0.996094,
    "aspect": 0.5331
  },
  "s_04_emerald_crystals": {
    "atlas": "sky",
    "col": 3,
    "row": 0,
    "u0": 0.381348,
    "v0": 0.87793,
    "u1": 0.493164,
    "v1": 0.996094,
    "aspect": 0.9463
  },
  "s_05_rounded_cloud_stones": {
    "atlas": "sky",
    "col": 4,
    "row": 0,
    "u0": 0.503906,
    "v0": 0.87793,
    "u1": 0.621094,
    "v1": 0.958008,
    "aspect": 1.4634
  },
  "s_06_marble_carved_stairs": {
    "atlas": "sky",
    "col": 5,
    "row": 0,
    "u0": 0.628906,
    "v0": 0.87793,
    "u1": 0.746094,
    "v1": 0.970703,
    "aspect": 1.2632
  },
  "s_07_taihu_scholar_rock": {
    "atlas": "sky",
    "col": 6,
    "row": 0,
    "u0": 0.769043,
    "v0": 0.87793,
    "u1": 0.855957,
    "v1": 0.996094,
    "aspect": 0.7355
  },
  "s_08_drifting_marble_orb": {
    "atlas": "sky",
    "col": 7,
    "row": 0,
    "u0": 0.878906,
    "v0": 0.87793,
    "u1": 0.996094,
    "v1": 0.98584,
    "aspect": 1.086
  },
  "s_09_peach_blossom_tree": {
    "atlas": "sky",
    "col": 0,
    "row": 1,
    "u0": 0.003906,
    "v0": 0.75293,
    "u1": 0.121094,
    "v1": 0.852539,
    "aspect": 1.1765
  },
  "s_10_cliff_cloud_pine": {
    "atlas": "sky",
    "col": 1,
    "row": 1,
    "u0": 0.128906,
    "v0": 0.75293,
    "u1": 0.246094,
    "v1": 0.84375,
    "aspect": 1.2903
  },
  "s_11_white_jade_bamboo": {
    "atlas": "sky",
    "col": 2,
    "row": 1,
    "u0": 0.253906,
    "v0": 0.75293,
    "u1": 0.371094,
    "v1": 0.870117,
    "aspect": 1.0
  },
  "s_12_cloud_lotus_gold": {
    "atlas": "sky",
    "col": 3,
    "row": 1,
    "u0": 0.378906,
    "v0": 0.75293,
    "u1": 0.496094,
    "v1": 0.836426,
    "aspect": 1.4035
  },
  "s_13_jade_orchid_spray": {
    "atlas": "sky",
    "col": 4,
    "row": 1,
    "u0": 0.503906,
    "v0": 0.75293,
    "u1": 0.621094,
    "v1": 0.864746,
    "aspect": 1.048
  },
  "s_14_lingzhi_mushrooms": {
    "atlas": "sky",
    "col": 5,
    "row": 1,
    "u0": 0.628906,
    "v0": 0.75293,
    "u1": 0.746094,
    "v1": 0.848145,
    "aspect": 1.2308
  },
  "s_15_star_moss_cushion": {
    "atlas": "sky",
    "col": 6,
    "row": 1,
    "u0": 0.753906,
    "v0": 0.75293,
    "u1": 0.871094,
    "v1": 0.818359,
    "aspect": 1.791
  },
  "s_16_white_plum_pot": {
    "atlas": "sky",
    "col": 7,
    "row": 1,
    "u0": 0.880371,
    "v0": 0.75293,
    "u1": 0.994629,
    "v1": 0.871094,
    "aspect": 0.9669
  },
  "s_17_petal_breeze_trail": {
    "atlas": "sky",
    "col": 0,
    "row": 2,
    "u0": 0.003906,
    "v0": 0.62793,
    "u1": 0.121094,
    "v1": 0.702637,
    "aspect": 1.5686
  },
  "s_18_khue_van_mini_tower": {
    "atlas": "sky",
    "col": 1,
    "row": 2,
    "u0": 0.130371,
    "v0": 0.62793,
    "u1": 0.244629,
    "v1": 0.746094,
    "aspect": 0.9669
  },
  "s_19_hex_tea_gazebo": {
    "atlas": "sky",
    "col": 2,
    "row": 2,
    "u0": 0.258301,
    "v0": 0.62793,
    "u1": 0.366211,
    "v1": 0.746094,
    "aspect": 0.9132
  },
  "s_20_cloud_tam_quan_gate": {
    "atlas": "sky",
    "col": 3,
    "row": 2,
    "u0": 0.378906,
    "v0": 0.62793,
    "u1": 0.496094,
    "v1": 0.728027,
    "aspect": 1.1707
  },
  "s_21_vermilion_balustrade": {
    "atlas": "sky",
    "col": 4,
    "row": 2,
    "u0": 0.503906,
    "v0": 0.62793,
    "u1": 0.621094,
    "v1": 0.708496,
    "aspect": 1.4545
  },
  "s_22_curved_stone_bridge": {
    "atlas": "sky",
    "col": 5,
    "row": 2,
    "u0": 0.628906,
    "v0": 0.62793,
    "u1": 0.746094,
    "v1": 0.708496,
    "aspect": 1.4545
  },
  "s_23_cloud_incense_censer": {
    "atlas": "sky",
    "col": 6,
    "row": 2,
    "u0": 0.762207,
    "v0": 0.62793,
    "u1": 0.862305,
    "v1": 0.746094,
    "aspect": 0.8471
  },
  "s_24_cloud_carved_stele": {
    "atlas": "sky",
    "col": 7,
    "row": 2,
    "u0": 0.892578,
    "v0": 0.62793,
    "u1": 0.982422,
    "v1": 0.746094,
    "aspect": 0.7603
  },
  "s_25_sky_tier_lantern": {
    "atlas": "sky",
    "col": 0,
    "row": 3,
    "u0": 0.022949,
    "v0": 0.50293,
    "u1": 0.102051,
    "v1": 0.621094,
    "aspect": 0.6694
  },
  "s_26_brush_stand_rack": {
    "atlas": "sky",
    "col": 1,
    "row": 3,
    "u0": 0.134766,
    "v0": 0.50293,
    "u1": 0.239746,
    "v1": 0.621094,
    "aspect": 0.8884
  },
  "s_27_duanxi_inkstone": {
    "atlas": "sky",
    "col": 2,
    "row": 3,
    "u0": 0.253906,
    "v0": 0.50293,
    "u1": 0.371094,
    "v1": 0.580078,
    "aspect": 1.519
  },
  "s_28_gilded_inkstick": {
    "atlas": "sky",
    "col": 3,
    "row": 3,
    "u0": 0.378906,
    "v0": 0.50293,
    "u1": 0.496094,
    "v1": 0.587891,
    "aspect": 1.3793
  },
  "s_29_xuan_paper_scroll": {
    "atlas": "sky",
    "col": 4,
    "row": 3,
    "u0": 0.503906,
    "v0": 0.50293,
    "u1": 0.621094,
    "v1": 0.57666,
    "aspect": 1.5894
  },
  "s_30_jade_bamboo_weight": {
    "atlas": "sky",
    "col": 5,
    "row": 3,
    "u0": 0.628906,
    "v0": 0.50293,
    "u1": 0.746094,
    "v1": 0.575195,
    "aspect": 1.6216
  },
  "s_31_lotus_finial_seal": {
    "atlas": "sky",
    "col": 6,
    "row": 3,
    "u0": 0.763184,
    "v0": 0.50293,
    "u1": 0.861328,
    "v1": 0.621094,
    "aspect": 0.8306
  },
  "s_32_guqin_stone_table": {
    "atlas": "sky",
    "col": 7,
    "row": 3,
    "u0": 0.878906,
    "v0": 0.50293,
    "u1": 0.996094,
    "v1": 0.575684,
    "aspect": 1.6107
  },
  "s_33_marble_go_board": {
    "atlas": "sky",
    "col": 0,
    "row": 4,
    "u0": 0.003906,
    "v0": 0.37793,
    "u1": 0.121094,
    "v1": 0.45166,
    "aspect": 1.5894
  },
  "s_34_jade_tea_tray": {
    "atlas": "sky",
    "col": 1,
    "row": 4,
    "u0": 0.128906,
    "v0": 0.37793,
    "u1": 0.246094,
    "v1": 0.447754,
    "aspect": 1.6783
  },
  "s_35_peach_fluffy_cloud": {
    "atlas": "sky",
    "col": 2,
    "row": 4,
    "u0": 0.253906,
    "v0": 0.37793,
    "u1": 0.371094,
    "v1": 0.452148,
    "aspect": 1.5789
  },
  "s_36_golden_scroll_cloud": {
    "atlas": "sky",
    "col": 3,
    "row": 4,
    "u0": 0.378906,
    "v0": 0.37793,
    "u1": 0.496094,
    "v1": 0.453613,
    "aspect": 1.5484
  },
  "s_37_kongming_sky_lantern": {
    "atlas": "sky",
    "col": 4,
    "row": 4,
    "u0": 0.509277,
    "v0": 0.37793,
    "u1": 0.615723,
    "v1": 0.496094,
    "aspect": 0.9008
  },
  "s_38_jade_wind_ribbon": {
    "atlas": "sky",
    "col": 5,
    "row": 4,
    "u0": 0.628906,
    "v0": 0.37793,
    "u1": 0.746094,
    "v1": 0.466309,
    "aspect": 1.326
  },
  "s_39_bronze_wind_chime": {
    "atlas": "sky",
    "col": 6,
    "row": 4,
    "u0": 0.770996,
    "v0": 0.37793,
    "u1": 0.853516,
    "v1": 0.496094,
    "aspect": 0.6983
  },
  "s_40_kui_star_halo": {
    "atlas": "sky",
    "col": 7,
    "row": 4,
    "u0": 0.878906,
    "v0": 0.37793,
    "u1": 0.996094,
    "v1": 0.464844,
    "aspect": 1.3483
  },
  "s_41_shooting_star_gem": {
    "atlas": "sky",
    "col": 0,
    "row": 5,
    "u0": 0.003906,
    "v0": 0.25293,
    "u1": 0.121094,
    "v1": 0.369141,
    "aspect": 1.0084
  },
  "s_42_crescent_halo_ring": {
    "atlas": "sky",
    "col": 1,
    "row": 5,
    "u0": 0.129883,
    "v0": 0.25293,
    "u1": 0.244629,
    "v1": 0.371094,
    "aspect": 0.9711
  },
  "s_43_jade_mist_whorl": {
    "atlas": "sky",
    "col": 2,
    "row": 5,
    "u0": 0.257812,
    "v0": 0.25293,
    "u1": 0.367188,
    "v1": 0.371094,
    "aspect": 0.9256
  },
  "s_44_white_crane_soaring": {
    "atlas": "sky",
    "col": 3,
    "row": 5,
    "u0": 0.378906,
    "v0": 0.25293,
    "u1": 0.496094,
    "v1": 0.331543,
    "aspect": 1.4907
  },
  "s_45_resting_young_crane": {
    "atlas": "sky",
    "col": 4,
    "row": 5,
    "u0": 0.503906,
    "v0": 0.25293,
    "u1": 0.621094,
    "v1": 0.363281,
    "aspect": 1.0619
  },
  "s_46_ink_swallow_trio": {
    "atlas": "sky",
    "col": 5,
    "row": 5,
    "u0": 0.628906,
    "v0": 0.25293,
    "u1": 0.746094,
    "v1": 0.338379,
    "aspect": 1.3714
  },
  "s_47_jade_rabbit_scroll": {
    "atlas": "sky",
    "col": 6,
    "row": 5,
    "u0": 0.76123,
    "v0": 0.25293,
    "u1": 0.863281,
    "v1": 0.371094,
    "aspect": 0.8636
  },
  "s_48_armillary_sphere_cloud": {
    "atlas": "sky",
    "col": 7,
    "row": 5,
    "u0": 0.889648,
    "v0": 0.25293,
    "u1": 0.984863,
    "v1": 0.371094,
    "aspect": 0.8058
  },
  "s_49_jade_gourd_tassel": {
    "atlas": "sky",
    "col": 0,
    "row": 6,
    "u0": 0.020508,
    "v0": 0.12793,
    "u1": 0.104004,
    "v1": 0.246094,
    "aspect": 0.7066
  },
  "s_50_landscape_folding_fan": {
    "atlas": "sky",
    "col": 1,
    "row": 6,
    "u0": 0.128906,
    "v0": 0.12793,
    "u1": 0.246094,
    "v1": 0.20166,
    "aspect": 1.5894
  }
};
