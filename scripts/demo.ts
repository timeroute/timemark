// Sample notes for the website's screenshots.
export interface Demo {
  main: string;
  second: string;
  search: string;
  labels: Record<"search" | "archive" | "settings" | "preview" | "outline" | "appearance" | "vault" | "general", string>;
  files: Record<string, string>;
}

export const DEMO: Record<"en" | "zh", Demo> = {
  en: {
    main: "Travel/Weekend in the hills.md",
    second: "Reading list.md",
    search: "trail",
    labels: { search: "Search", archive: "Archive", settings: "Settings", preview: "Preview", outline: "Outline", appearance: "Appearance", vault: "Vault", general: "General" },
    files: {
      "Travel/Weekend in the hills.md": `# Weekend in the hills

After the rain, the **far ridges** turn a soft blue. We'll leave early and follow the old trail along the river.

> Bring fewer things. The best view is the one you stop for.

## Plan

- [x] Book the cabin by the river
- [x] Charge the camera
- [ ] Check the weather on Friday

## Routes

| Trail | Distance | Time |
| --- | ---: | --- |
| River loop | 6 km | 2 h |
| East ridge | 11 km | 4 h |
| Pine grove | 3 km | 1 h |

## Packing

1. Rain jacket and a warm layer
2. Notebook and a pencil

\`\`\`ts
const pace = 3; // km per hour
const hours = (km: number) => km / pace;
\`\`\`

## Afterwards

Pick ten photos and write down what the evening sounded like.
`,
      "Travel/Coastal towns.md": "# Coastal towns\n\nThe cliff trail links three fishing villages.\n",
      "Travel/Packing checklist.md": "# Packing checklist\n\n- Trail map\n- Water bottle\n",
      "Work/Launch checklist.md": "# Launch checklist\n\nShip on Thursday.\n",
      "Work/Meeting notes.md": "# Meeting notes\n\nKeep the release notes short.\n",
      "Journal/Morning pages.md": "# Morning pages\n\nWalked the park trail before breakfast.\n",
      "Reading list.md": "# Reading list\n\n- A field guide to trail running\n- Essays on walking\n- The quiet art of notebooks\n",
      "Ideas.md": "# Ideas\n\nSketch a paper map of every trail this year.\n",
    },
  },
  zh: {
    main: "旅行/山中周末.md",
    second: "读书清单.md",
    search: "山路",
    labels: { search: "搜索", archive: "存档", settings: "设置", preview: "预览", outline: "大纲", appearance: "外观", vault: "仓库", general: "通用" },
    files: {
      "旅行/山中周末.md": `# 山中周末

雨后的**远山**泛着淡淡的青色。我们打算清早出发，沿着河边的旧山路慢慢走。

> 少带些行李。最好的风景，总在停下来的地方。

## 出发准备

- [x] 订好河边的木屋
- [x] 给相机充好电
- [ ] 周五再看一次天气

## 路线

| 路线 | 距离 | 用时 |
| --- | ---: | --- |
| 溪谷环线 | 6 km | 2 小时 |
| 东峰山脊 | 11 km | 4 小时 |
| 松林小径 | 3 km | 1 小时 |

## 随身物品

1. 冲锋衣和一件保暖外套
2. 笔记本和一支铅笔

\`\`\`ts
const pace = 3; // km/h
const hours = (km: number) => km / pace;
\`\`\`

## 回来以后

挑出十张照片，记下傍晚听见的声音。
`,
      "旅行/海边小镇.md": "# 海边小镇\n\n一条沿海的山路串起三个渔村。\n",
      "旅行/行李清单.md": "# 行李清单\n\n- 山路地图\n- 水壶\n",
      "工作/发布清单.md": "# 发布清单\n\n周四上线。\n",
      "工作/会议记录.md": "# 会议记录\n\n发布说明写得简短一些。\n",
      "日记/晨间随笔.md": "# 晨间随笔\n\n早饭前沿着公园的山路走了一圈。\n",
      "读书清单.md": "# 读书清单\n\n- 徒步指南：认识山路\n- 关于散步的散文\n- 笔记的艺术\n",
      "灵感.md": "# 灵感\n\n把今年走过的每条山路画成一张纸地图。\n",
    },
  },
};
