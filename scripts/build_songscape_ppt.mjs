import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runtimeNodeModules = "C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules";
const artifactToolPath = path.join(runtimeNodeModules, "@oai", "artifact-tool", "dist", "artifact_tool.mjs");
const utilitiesPath = "C:/Users/20678/.codex/plugins/cache/openai-primary-runtime/presentations/26.1123.11515/skills/presentations/container_tools/artifact_tool_utils.mjs";
const skillDir = "C:/Users/20678/.codex/plugins/cache/openai-primary-runtime/presentations/26.1123.11515/skills/presentations";
const runtimePython = "C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt/dependencies/python/python.exe";
const integrityValidator = path.join(skillDir, "container_tools", "inspect_presentation_package_integrity.py");
const layoutValidator = path.join(skillDir, "container_tools", "inspect_presentation_layout_geometry.py");
const { Presentation, PresentationFile } = await import(pathToFileURL(artifactToolPath).href);
const { finalizePresentation } = await import(pathToFileURL(utilitiesPath).href);

const buildDir = path.join(root, "build", "ppt");
const outputDir = path.join(root, "outputs");
const assetsDir = path.join(outputDir, "assets");
const candidatePath = path.join(buildDir, "songscape-candidate.pptx");
const finalPath = path.join(outputDir, "项目分享.pptx");
const previewDir = path.join(outputDir, "预览");
const validationPath = path.join(buildDir, "项目分享.validation.json");
await fs.mkdir(buildDir, { recursive: true });
await fs.mkdir(outputDir, { recursive: true });
await fs.mkdir(previewDir, { recursive: true });
await fs.rm(candidatePath, { force: true });
await fs.rm(finalPath, { force: true });
await fs.rm(validationPath, { force: true });

const assetNames = [
  "01-listening-room.png",
  "02-breakout-lab.png",
  "03-echo-atlas.png",
  "all-too-well-chart-section.png",
];
const assetBytes = new Map(await Promise.all(assetNames.map(async (name) => [name, await fs.readFile(path.join(assetsDir, name))])));

const C = {
  ink: "#173B34",
  deep: "#0D2A25",
  moss: "#33594B",
  cream: "#F7F0DC",
  paper: "#FFFBF0",
  red: "#B85E4C",
  lime: "#D6F85D",
  mist: "#D9E6DD",
  gray: "#65726B",
  line: "#CFC7B7",
  warmGray: "#A89E8C",
  blue: "#6C9BB2",
};
const F = { cn: "Microsoft YaHei", display: "Georgia" };
const slideSize = { width: 1280, height: 720 };
const presentation = Presentation.create({ slideSize });

function box(slide, left, top, width, height, fill, name = "surface") {
  return slide.shapes.add({
    geometry: "rect",
    name,
    position: { left, top, width, height },
    fill,
    line: { style: "solid", fill: "none", width: 0 },
  });
}

function rule(slide, left, top, width, color = C.line, height = 1) {
  return box(slide, left, top, width, height, color, "rule");
}

function text(slide, value, left, top, width, height, options = {}) {
  const shape = slide.shapes.add({
    geometry: "textbox",
    name: options.name || "text",
    position: { left, top, width, height },
    fill: "none",
    line: { style: "solid", fill: "none", width: 0 },
  });
  shape.text = value;
  shape.text.style = {
    typeface: options.typeface || F.cn,
    fontSize: options.fontSize || "18pt",
    color: options.color || C.ink,
    bold: options.bold ?? false,
    italic: options.italic ?? false,
    alignment: options.alignment || "left",
    verticalAlignment: options.verticalAlignment || "top",
    lineSpacing: options.lineSpacing || 1.15,
    autoFit: "shrinkText",
    insets: options.insets ?? 0,
  };
  return shape;
}

function eyebrow(slide, value, left, top, width, color = C.red) {
  return text(slide, value.toUpperCase(), left, top, width, 22, {
    typeface: F.cn,
    fontSize: "10pt",
    color,
    bold: true,
    name: "eyebrow",
  });
}

function pageNumber(slide, page, dark = false) {
  const color = dark ? "#B8C6B7" : C.gray;
  rule(slide, 72, 671, 64, color, 1);
  text(slide, `0${page}`, 148, 657, 44, 22, { fontSize: "10pt", color, bold: true });
  text(slide, "The Songscape · 数据科学导论", 976, 657, 232, 22, { fontSize: "9pt", color, alignment: "right" });
}

function addImage(slide, fileName, left, top, width, height, options = {}) {
  const bytes = assetBytes.get(fileName);
  if (!bytes) throw new Error(`Missing presentation asset: ${fileName}`);
  return slide.images.add({
    blob: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    contentType: "image/png",
    alt: options.alt || fileName,
    fit: options.fit || "cover",
    position: { left, top, width, height },
    geometry: options.geometry || "rect",
    borderRadius: options.borderRadius,
    crop: options.crop,
  });
}

function note(slide, value) {
  slide.speakerNotes.text = value;
  slide.speakerNotes.setVisible(true);
}

function metric(slide, value, label, left, top, width, options = {}) {
  text(slide, value, left, top, width, 54, {
    typeface: F.display,
    fontSize: options.valueSize || "30pt",
    color: options.color || C.ink,
    bold: false,
    name: "metric-value",
  });
  text(slide, label, left, top + 58, width, 38, {
    fontSize: "11pt",
    color: options.labelColor || C.gray,
    bold: true,
    name: "metric-label",
  });
}

function columnLabel(slide, label, body, left, top, width, color = C.red, bodyColor = C.ink) {
  eyebrow(slide, label, left, top, width, color);
  text(slide, body, left, top + 28, width, 118, {
    fontSize: "17pt",
    color: bodyColor,
    lineSpacing: 1.25,
  });
}

// 1. Cover
{
  const slide = presentation.slides.add();
  slide.background.fill = C.cream;
  box(slide, 0, 0, 18, 720, C.red, "cover-accent");
  eyebrow(slide, "数据科学导论 · 项目分享", 72, 72, 310);
  text(slide, "The Songscape", 72, 112, 610, 86, {
    typeface: F.display,
    fontSize: "52pt",
    color: C.ink,
    name: "cover-title",
  });
  text(slide, "把歌曲的公共爆发轨迹\n和私人听歌记忆放进同一个产品", 76, 216, 515, 108, {
    fontSize: "24pt",
    color: C.ink,
    lineSpacing: 1.15,
    name: "cover-subtitle",
  });
  text(slide, "The Listening Room · The Breakout Lab · The Echo Atlas", 76, 351, 530, 26, {
    fontSize: "12pt",
    color: C.gray,
    name: "cover-labels",
  });
  addImage(slide, "01-listening-room.png", 665, 56, 560, 570, {
    alt: "The Listening Room 页面截图",
    crop: { left: 0.03, top: 0.03, right: 0.03, bottom: 0.11 },
  });
  rule(slide, 72, 571, 456, C.ink, 1);
  text(slide, "课堂汇报 · 约 5 分钟", 72, 594, 360, 24, { fontSize: "12pt", color: C.gray });
  pageNumber(slide, 1);
  note(slide, "开场约20秒。这个项目从一个兴趣问题出发：歌曲怎样被大众听见，又怎样被一个人记住。Songscape 把榜单数据和个人听歌体验放进同一个产品。右侧是实际完成的 The Listening Room 页面。来源：项目当前网页截图。 ");
}

// 2. Problem and product
{
  const slide = presentation.slides.add();
  slide.background.fill = C.paper;
  eyebrow(slide, "项目问题与产品结构", 72, 58, 260);
  text(slide, "同一首歌，有两条生命线", 72, 92, 730, 62, {
    typeface: F.display,
    fontSize: "38pt",
    color: C.ink,
    name: "title",
  });
  text(slide, "我把“公共市场表现”和“私人听歌记忆”放到同一个交互链路里。", 72, 166, 720, 32, {
    fontSize: "17pt",
    color: C.gray,
  });
  rule(slide, 72, 233, 1136, C.line, 1);
  text(slide, "公共生命", 72, 269, 180, 28, { fontSize: "13pt", color: C.red, bold: true });
  text(slide, "The Breakout Lab", 72, 309, 320, 38, { typeface: F.display, fontSize: "24pt", color: C.ink });
  text(slide, "搜索 Billboard 档案，观察首次上榜、峰值、在榜时长和关键时间节点。", 72, 364, 330, 78, { fontSize: "16pt", color: C.ink, lineSpacing: 1.22 });
  text(slide, "私人生命", 478, 269, 180, 28, { fontSize: "13pt", color: C.red, bold: true });
  text(slide, "The Echo Atlas", 478, 309, 300, 38, { typeface: F.display, fontSize: "24pt", color: C.ink });
  text(slide, "把歌和用户写下的地点、衣服、气味、天气组合成可翻阅的故事书与记忆卡。", 478, 364, 335, 78, { fontSize: "16pt", color: C.ink, lineSpacing: 1.22 });
  text(slide, "入口", 888, 269, 180, 28, { fontSize: "13pt", color: C.red, bold: true });
  text(slide, "The Listening Room", 888, 309, 300, 38, { typeface: F.display, fontSize: "24pt", color: C.ink });
  text(slide, "用户从同一个房间进入 Lab 或 Atlas，歌曲页面之间可以相互跳转。", 888, 364, 300, 78, { fontSize: "16pt", color: C.ink, lineSpacing: 1.22 });
  box(slide, 72, 515, 1136, 1, C.line);
  text(slide, "研究问题：歌曲何时、怎样进入公众视野？\n同一首歌为什么会触发不同的个人记忆？", 72, 542, 930, 74, {
    fontSize: "20pt",
    color: C.ink,
    lineSpacing: 1.18,
  });
  pageNumber(slide, 2);
  note(slide, "约30秒。产品不是单独的可视化页面。The Listening Room 是入口，Breakout Lab 负责公共数据，Echo Atlas 负责私人叙事，用户可以从一首歌的榜单页面直接进入它的故事书。 ");
}

// 3. Data
{
  const slide = presentation.slides.add();
  slide.background.fill = C.cream;
  eyebrow(slide, "数据来源与结构", 72, 58, 240);
  text(slide, "把周榜档案变成可查询的数据层", 72, 92, 870, 58, {
    typeface: F.display,
    fontSize: "36pt",
    color: C.ink,
    name: "title",
  });
  text(slide, "Billboard Hot 100 是主数据，Spotify 用于补充专辑封面、艺人照片、发行信息和歌曲链接。", 72, 164, 1035, 30, { fontSize: "16pt", color: C.gray });
  metric(slide, "3,565", "期周榜", 72, 228, 190);
  metric(slide, "356,487", "条周榜记录", 346, 228, 250);
  metric(slide, "32,778", "歌曲—艺人组合", 694, 228, 255);
  rule(slide, 72, 340, 1136, C.line, 1);
  text(slide, "数据库中的一条记录", 72, 372, 260, 30, { fontSize: "18pt", color: C.ink, bold: true });
  const table = slide.tables.add({
    rows: 2,
    columns: 7,
    left: 72,
    top: 420,
    width: 1136,
    height: 122,
    values: [
      ["榜单日期", "当周名次", "上周名次", "历史最高", "在榜周数", "歌曲名", "艺人"],
      ["chart_date", "position", "previous_position", "peak_position", "weeks_on_chart", "title", "artist"],
    ],
    columnWidths: [150, 130, 130, 130, 130, 236, 230],
  });
  table.borders.assign({ style: "solid", fill: C.line, width: 1 });
  for (let col = 0; col < 7; col += 1) {
    table.getCell(0, col).fill = C.ink;
    table.getCell(0, col).text.style = { typeface: F.cn, fontSize: "11pt", bold: true, color: C.cream, alignment: "center" };
    table.getCell(1, col).fill = C.paper;
    table.getCell(1, col).text.style = { typeface: F.cn, fontSize: "10pt", color: C.moss, alignment: "center" };
  }
  text(slide, "Spotify 字段作为补充元数据，不替代 Billboard 的榜单分析。", 72, 572, 700, 24, { fontSize: "13pt", color: C.gray });
  pageNumber(slide, 3);
  note(slide, "约35秒。核心数据来自公开维护的 Billboard Hot 100 周榜档案。我通过 Codex 下载 JSON，整理到 SQLite，再导出清洗后的 CSV。当前版本包含 3,565 期周榜和 356,487 条记录。Spotify 只补充产品展示所需的信息。来源：data/cleaned/quality_report.json；Spotify Web API。 ");
}

// 4. Cleaning
{
  const slide = presentation.slides.add();
  slide.background.fill = C.paper;
  eyebrow(slide, "数据处理与质量控制", 72, 58, 280);
  text(slide, "清洗不是把异常藏起来", 72, 92, 760, 58, { typeface: F.display, fontSize: "38pt", color: C.ink, name: "title" });
  text(slide, "我保留原始信息，并把影响分析的情况单独记录。", 72, 164, 720, 28, { fontSize: "17pt", color: C.gray });
  rule(slide, 72, 230, 1136, C.line, 1);
  columnLabel(slide, "01 · 统一标识", "去除首尾空格，统一歌曲名和艺人名的比较格式，避免同一首歌被拆成多条。", 72, 272, 288);
  columnLabel(slide, "02 · 验证字段", "检查名次是否在 1 至 100，检查在榜周数是否至少为 1。无非法值被删除。", 456, 272, 288);
  columnLabel(slide, "03 · 保留质量标记", "13 期历史榜单不足 100 条，保留并标记为不完整周榜。", 840, 272, 288);
  rule(slide, 72, 462, 1136, C.line, 1);
  text(slide, "生命周期分析中的重复记录", 72, 498, 380, 26, { fontSize: "16pt", color: C.ink, bold: true });
  text(slide, "13 条“同一首歌、同一周”重复记录：原始表完整保留；计算歌曲生命周期时，只取名次更高的一条，并写入质量标记。", 72, 540, 940, 54, {
    fontSize: "15pt",
    color: C.ink,
    lineSpacing: 1.22,
  });
  text(slide, "不补造缺失数据", 988, 505, 178, 42, { typeface: F.display, fontSize: "22pt", color: C.red, alignment: "right" });
  pageNumber(slide, 4);
  note(slide, "约35秒。清洗时我做了三个判断：统一身份字段、验证数值范围、把数据质量问题显示出来。13 期不完整周榜没有被补成100条，13 条重复映射也没有被悄悄删除。来源：data/cleaned/quality_report.json。 ");
}

// 5. Method
{
  const slide = presentation.slides.add();
  slide.background.fill = C.deep;
  eyebrow(slide, "分析方法", 72, 58, 180, C.lime);
  text(slide, "从每周名次到歌曲生命周期", 72, 92, 850, 60, { typeface: F.display, fontSize: "38pt", color: C.cream, name: "title" });
  text(slide, "所有解释都以可观察到的周榜路径为基础。", 72, 165, 650, 28, { fontSize: "17pt", color: "#BECFC0" });
  addImage(slide, "all-too-well-chart-section.png", 740, 64, 468, 352, {
    alt: "All Too Well 的实际生命周期图截图",
    crop: { left: 0, top: 0, right: 0.14, bottom: 0 },
  });
  const steps = [
    ["按时间排序", "每首歌的周榜记录按日期排列"],
    ["计算指标", "首次上榜、峰值、峰值日期、在榜周数、上升速度"],
    ["识别轨迹", "快速爆发、慢热爬升、短期冲高后回落等"],
    ["叠加背景", "MV、演出、专辑上线等只作为同期注释"],
  ];
  steps.forEach(([heading, body], index) => {
    const top = 254 + index * 86;
    text(slide, String(index + 1).padStart(2, "0"), 72, top, 48, 26, { typeface: F.display, fontSize: "18pt", color: C.lime });
    text(slide, heading, 138, top - 1, 216, 26, { fontSize: "18pt", color: C.cream, bold: true });
    text(slide, body, 138, top + 30, 530, 40, { fontSize: "13pt", color: "#BECFC0", lineSpacing: 1.12 });
    if (index < steps.length - 1) rule(slide, 72, top + 77, 596, "#38554C", 1);
  });
  text(slide, "注意：事件注释说明“同时出现的背景”，不证明某个事件单独导致排名变化。", 72, 637, 916, 22, { fontSize: "12pt", color: C.lime });
  pageNumber(slide, 5, true);
  note(slide, "约35秒。每首歌的记录先按日期排序，再计算首次上榜、峰值和在榜周数。图中把 No.1 放在最上方，曲线向上代表名次变好。公开事件只作为同一时期的背景信息，不用来直接证明因果。来源：项目内 Breakout Lab 图表与 Billboard 周榜数据。 ");
}

// 6. Case study with editable chart
{
  const slide = presentation.slides.add();
  slide.background.fill = C.cream;
  eyebrow(slide, "案例：All Too Well (Taylor’s Version)", 72, 58, 430);
  text(slide, "一首首周登顶、随后快速回落的歌", 72, 92, 940, 58, { typeface: F.display, fontSize: "36pt", color: C.ink, name: "title" });
  text(slide, "2021 年 11 月 27 日首周 No.1，观察到 15 周在榜。", 72, 164, 650, 28, { fontSize: "17pt", color: C.gray });
  box(slide, 72, 226, 850, 360, C.paper, "chart-surface");
  const categories = ["11/27", "12/04", "12/11", "12/18", "12/25", "01/01", "01/08", "01/15", "01/22", "01/29", "02/05", "02/12", "02/19", "02/26", "03/05"];
  const ranks = [1, 4, 21, 42, 59, 68, 66, 55, 82, 74, 77, 75, 84, 96, 99];
  const chart = slide.charts.add("line", {
    position: { left: 96, top: 256, width: 798, height: 294 },
    categories,
    series: [{
      name: "Billboard ranking score",
      values: ranks.map((rank) => 101 - rank),
      line: { style: "solid", fill: C.red, width: 3 },
      marker: { symbol: "circle", size: 6, fill: C.red },
    }],
    hasLegend: false,
    lineOptions: { grouping: "standard", smooth: false },
    chartFill: C.paper,
    plotAreaFill: C.paper,
    xAxis: {
      textStyle: { typeface: F.cn, fontSize: "8pt", fill: C.gray },
      line: { style: "solid", fill: C.line, width: 1 },
      majorGridlines: null,
    },
    yAxis: {
      min: 0,
      max: 100,
      majorUnit: 25,
      title: { text: "排名表现\n(100 = No.1)", textStyle: { typeface: F.cn, fontSize: "9pt", fill: C.gray } },
      textStyle: { typeface: F.cn, fontSize: "8pt", fill: C.gray },
      line: { style: "solid", fill: C.line, width: 1 },
      majorGridlines: { style: "solid", fill: "#E5DDCD", width: 1 },
    },
  });
  text(slide, "首周 No.1", 110, 236, 130, 22, { fontSize: "11pt", color: C.red, bold: true });
  rule(slide, 956, 226, 252, C.line, 1);
  metric(slide, "#1", "最高名次", 956, 244, 220, { valueSize: "36pt", color: C.red });
  rule(slide, 956, 351, 252, C.line, 1);
  metric(slide, "15", "观察到的在榜周数", 956, 369, 220, { valueSize: "36pt", color: C.ink });
  rule(slide, 956, 476, 252, C.line, 1);
  text(slide, "曲线解读", 956, 498, 220, 22, { fontSize: "12pt", color: C.red, bold: true });
  text(slide, "首周峰值后快速下降，1 月有小幅回升。它描述市场表现，不证明某个活动单独造成变化。", 956, 530, 230, 78, { fontSize: "13pt", color: C.ink, lineSpacing: 1.18 });
  text(slide, "数据：Billboard Hot 100 weekly archive", 72, 610, 500, 22, { fontSize: "11pt", color: C.gray });
  pageNumber(slide, 6);
  note(slide, "约50秒。这是 All Too Well 的真实周榜轨迹。它在2021年11月27日首周 No.1，随后很快回落，在2022年3月5日结束第15个观察周。图中数值用 100 代表 No.1，使 No.1 显示在最上方；原始名次保存在数据表中。短片、专辑上线和演出可以作为同期背景，但不能据此断言因果。来源：Billboard Hot 100 weekly archive；Songscape data.js。 ");
}

// 7. Product and Codex collaboration
{
  const slide = presentation.slides.add();
  slide.background.fill = C.paper;
  eyebrow(slide, "项目成果与 Codex 协作", 72, 58, 300);
  text(slide, "从数据分析走到可交互的产品", 72, 92, 850, 58, { typeface: F.display, fontSize: "36pt", color: C.ink, name: "title" });
  text(slide, "用户能搜索任意档案歌曲；三首内置歌曲还可以进入完整的 Atlas 和记忆卡流程。", 72, 164, 1045, 28, { fontSize: "16pt", color: C.gray });
  addImage(slide, "02-breakout-lab.png", 72, 232, 530, 255, { alt: "The Breakout Lab 搜索界面", crop: { left: 0.06, top: 0.05, right: 0.06, bottom: 0.40 } });
  addImage(slide, "03-echo-atlas.png", 628, 232, 580, 255, { alt: "The Echo Atlas 翻页书界面", crop: { left: 0.02, top: 0.10, right: 0.02, bottom: 0.35 } });
  rule(slide, 72, 523, 1136, C.line, 1);
  eyebrow(slide, "真实提问", 72, 540, 180);
  text(slide, "“根据每一期 Hot 100 档案和 Spotify API，整理成数据库。”", 72, 570, 310, 50, { fontSize: "12pt", color: C.ink, italic: true, lineSpacing: 1.15 });
  eyebrow(slide, "Codex 结果", 72, 630, 180, C.moss);
  text(slide, "下载 JSON，建立 SQLite 数据表。", 72, 652, 320, 22, { fontSize: "11pt", color: C.gray });
  eyebrow(slide, "追问", 456, 540, 120);
  text(slide, "“看看数据包含哪些，并清洗一下。”", 456, 570, 300, 50, { fontSize: "12pt", color: C.ink, italic: true, lineSpacing: 1.15 });
  eyebrow(slide, "Codex 结果", 456, 630, 180, C.moss);
  text(slide, "生成质量报告，标记 13 期不完整榜单与 13 条重复映射。", 456, 652, 310, 30, { fontSize: "10pt", color: C.gray, lineSpacing: 1.12 });
  eyebrow(slide, "继续调整", 840, 540, 160);
  text(slide, "“Breakout Lab 加搜索，任何歌曲都能查。”", 840, 570, 360, 50, { fontSize: "12pt", color: C.ink, italic: true, lineSpacing: 1.15 });
  eyebrow(slide, "Codex 结果", 840, 630, 180, C.moss);
  text(slide, "接入搜索 API，展示生命周期与可用的 Spotify 元数据。", 840, 652, 330, 30, { fontSize: "10pt", color: C.gray, lineSpacing: 1.12 });
  pageNumber(slide, 7);
  note(slide, "约45秒。项目成果有两层：数据层支持任意归档歌曲的搜索和生命周期图；产品层为三首选定歌曲做了完整的 Echo Atlas。Codex 帮我完成下载、数据库整理、清洗检查、前端搜索与视觉迭代，但清洗规则、数据边界和页面取舍由我确认。这里展示的是我们实际对话中的关键提问。 ");
}

// 8. Checks, limits, takeaways
{
  const slide = presentation.slides.add();
  slide.background.fill = C.deep;
  eyebrow(slide, "检查、局限与收获", 72, 58, 270, C.lime);
  text(slide, "把兴趣题目做成可解释的数据产品", 72, 92, 920, 60, { typeface: F.display, fontSize: "37pt", color: C.cream, name: "title" });
  rule(slide, 72, 206, 1136, "#38554C", 1);
  columnLabel(slide, "检查", "字段缺失、名次范围、重复记录、页面搜索与保存流程都做了检查。", 72, 246, 305, C.lime, "#BECFC0");
  columnLabel(slide, "局限", "Hot 100 只代表榜单表现；事件注释不构成因果；补充元数据可能存在更新时间差；本地保存不会跨设备同步。", 466, 246, 326, C.lime, "#BECFC0");
  columnLabel(slide, "收获", "把模糊的兴趣转成数据问题，建立透明的清洗规则，区分相关与因果，并完成从分析到产品表达。", 882, 246, 326, C.lime, "#BECFC0");
  rule(slide, 72, 486, 1136, "#38554C", 1);
  text(slide, "下一步", 72, 526, 130, 24, { fontSize: "13pt", color: C.lime, bold: true });
  text(slide, "增加更多 Atlas 书册、定时刷新榜单数据、把 The Kept Line 放到云端保存。", 72, 566, 910, 36, { fontSize: "21pt", color: C.cream, lineSpacing: 1.12 });
  text(slide, "谢谢", 1044, 544, 164, 46, { typeface: F.display, fontSize: "30pt", color: C.lime, alignment: "right" });
  pageNumber(slide, 8, true);
  note(slide, "约35秒。最后我做了结果和功能检查。项目仍有边界：Hot 100 不代表所有听歌行为，公开事件也不能直接解释排名变化。最大的收获是把一个音乐兴趣题目变成了可验证的数据问题，并且做成可继续扩展的产品。 ");
}

for (const [index, slide] of presentation.slides.items.entries()) {
  const blob = await presentation.export({ slide, format: "png", scale: 1.5 });
  await fs.writeFile(path.join(previewDir, `slide-${String(index + 1).padStart(2, "0")}.png`), new Uint8Array(await blob.arrayBuffer()));
}
const montage = await presentation.export({ format: "webp", montage: true, scale: 0.7 });
await fs.writeFile(path.join(previewDir, "项目分享-总览.webp"), new Uint8Array(await montage.arrayBuffer()));

const pptx = await PresentationFile.exportPptx(presentation);
await pptx.save(candidatePath);

const requirements = {
  explicitTotalSlideCount: 8,
  requiredNativeTableOwnerSlides: [3],
  requiredNativeChartOwnerSlides: [6],
  materializeLiteralChartWorkbooks: true,
  fontPolicy: { basis: "design", families: [F.cn, F.display] },
};
await finalizePresentation({
  ...requirements,
  workspaceDir: root,
  candidatePath,
  finalPath,
  pythonExecutable: runtimePython,
  integrityValidatorPath: integrityValidator,
  layoutValidatorPath: layoutValidator,
  layoutArgs: [
    "--expected-slide-size-emu", "12192000,6858000",
    "--validate-heading-fit",
    "--validate-heading-punctuation",
    "--require-native-table-slide", "3",
  ],
  receiptPath: validationPath,
});

console.log(JSON.stringify({ finalPath, previewDir }, null, 2));
