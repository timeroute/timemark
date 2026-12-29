// The settings window: a list of sections beside the chosen section.
import { LANGUAGES, type LanguageChoice, type Message, msg, t } from "./i18n";
import { appInfo, colorScheme, computed, type JSX, keymap, linkedSignal, Scroll, type Signal, signal, Text, View } from "nsh";
import { AlertDialog, Button, Dialog, Input, type InputProps, Select, type SelectItem, Switch } from "nsh/base";
import * as appearance from "./appearance";
import { ACCENTS, type Look, MAX_SIZE, MAX_SPACING, MIN_SIZE, MIN_SPACING, type Scheme } from "./appearance";
import { installedFonts, type InstalledFont } from "./fonts";
import { replaceKey } from "./findbar";
import { Hint, Icon, IconButton, icons } from "./icons";
import manifest from "../nsh.json";
import { PaperGallery } from "./preview";
import * as s3 from "./s3";
import { backupVault, restoreVault, type Session } from "./session";
import { defaultVault, messageOf, notesIn } from "./vault";

type Section = "general" | "appearance" | "vault" | "about";
type S3Field = Exclude<keyof s3.S3Config, "path_style">;

const SECTIONS: { id: Section; title: Message; icon: string }[] = [
  { id: "general", title: msg("通用"), icon: icons.general },
  { id: "appearance", title: msg("外观"), icon: icons.appearance },
  { id: "vault", title: msg("仓库"), icon: icons.vault },
  { id: "about", title: msg("关于"), icon: icons.about },
];

/** State that outlives the settings window. */
export class Preferences {
  readonly open = signal(false);
  readonly section = signal<Section>("general");
  readonly fonts = signal<InstalledFont[]>([]);
  /** S3 settings as typed, kept until saved. */
  readonly draft: Signal<s3.S3Config>;
  readonly autoUpload: Signal<boolean>;
  readonly message = signal("");
  private busy = false;

  constructor(
    readonly session: Session,
    readonly remote: Signal<string[]>,
  ) {
    this.draft = signal(session.settings().s3);
    this.autoUpload = signal(session.settings().auto_upload);
  }

  show(section?: Section) {
    if (section) this.section.set(section);
    if (!this.busy) this.message.set("");
    installedFonts().then((fonts) => this.fonts.set(fonts));
    this.open.set(true);
  }

  clearMessage() {
    if (!this.busy) this.message.set("");
  }

  close() {
    this.open.set(false);
  }

  change(change: Partial<Look>) {
    this.session.updateSettings({ look: appearance.normalize({ ...this.session.look(), ...change }) });
  }

  edit(change: Partial<s3.S3Config>) {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  tell(message: string) {
    this.message.set(message);
    this.session.status.set(message);
  }

  /** Runs one S3 task at a time against the typed settings. */
  async run(doing: string, task: (config: s3.S3Config) => Promise<string | null>) {
    if (this.busy) return;
    const config = this.draft();
    if (!s3.ready(config)) {
      this.tell(t("请先填写完整的 S3 配置"));
      return;
    }
    const before = this.message();
    this.busy = true;
    this.message.set(doing);
    try {
      const done = await task(config);
      if (done === null) this.message.set(before);
      else this.tell(done);
    } catch (error) {
      this.tell(messageOf(error));
    } finally {
      this.busy = false;
    }
  }
}

/** A centered modal over a dimmed window. */
export function Modal(props: { label: string; onClose: () => void; class: string; children: JSX.Element }) {
  return (
    <Dialog
      accessibilityLabel={props.label}
      animation="fade"
      closeOnEscape
      closeOnBackdropPress
      backdropStyle={{ backgroundColor: "#00000088" }}
      onOpenChange={(e) => {
        if (!e.open) props.onClose();
      }}
      class={`m-auto ${props.class}`}
    >
      {props.children}
    </Dialog>
  );
}

export function PreferencesDialog(props: { prefs: Preferences }) {
  const prefs = props.prefs;
  return (
    <Modal
      label={t("设置")}
      onClose={() => prefs.close()}
      class="w-[800px] max-w-[94%] h-[600px] max-h-[92%] flex-row overflow-hidden rounded-[12px] border border-border bg-background text-foreground"
    >
      <View class="w-[170px] shrink-0 p-2 gap-1 bg-sidebar border-r border-border">
        <Text class="p-2 text-[12px] font-semibold text-muted-foreground">{t("设置")}</Text>
        {SECTIONS.map((section) => (
          <Button
            selected={prefs.section() === section.id}
            onPress={() => prefs.section.set(section.id)}
            class="h-[32px] px-2 gap-2 flex-row items-center rounded-[6px] cursor-pointer text-sidebar-foreground hover:bg-sidebar-accent selected:bg-accent selected:hover:bg-accent selected:text-accent-foreground"
          >
            <Icon of={section.icon} size={16} />
            <Text class="text-[13px]">{t(section.title)}</Text>
          </Button>
        ))}
      </View>
      <View class="flex-1 min-w-0">
        <View class="h-[52px] shrink-0 pl-6 pr-3 flex-row items-center justify-between">
          <Text class="text-[17px] font-semibold">{t(SECTIONS.find((s) => s.id === prefs.section())!.title)}</Text>
          <View class="flex-row gap-1">
            <If when={prefs.section() === "appearance"}>
              <IconButton icon={icons.reset} label={t("恢复默认外观")} onPress={() => prefs.change(appearance.DEFAULT_LOOK)} />
            </If>
            <IconButton icon={icons.close} label={t("关闭")} onPress={() => prefs.close()} />
          </View>
        </View>
        <If when={prefs.section() === "general"}>
          <Page>
            <GeneralPage prefs={prefs} />
          </Page>
        </If>
        <If when={prefs.section() === "appearance"}>
          <Page>
            <AppearancePage prefs={prefs} />
          </Page>
        </If>
        <If when={prefs.section() === "vault"}>
          <Page>
            <VaultPage prefs={prefs} />
          </Page>
        </If>
        <If when={prefs.section() === "about"}>
          <Page>
            <AboutPage />
          </Page>
        </If>
      </View>
    </Modal>
  );
}

// General

const CHOICES: [LanguageChoice, string | null][] = [["system", null], ...LANGUAGES];

function GeneralPage(props: { prefs: Preferences }) {
  const session = props.prefs.session;
  return (
    <>
      <Group title={t("语言")}>
        <Row title={t("界面语言")} hint={t("默认跟随系统语言。")}>
          <View class="flex-row shrink-0 p-[2px] gap-[2px] rounded-[8px] bg-background">
            {CHOICES.map(([choice, name]) => (
              <Button
                testID={`language:${choice}`}
                selected={session.settings().language === choice}
                onPress={() => void session.updateSettings({ language: choice })}
                class="h-[26px] px-3 items-center justify-center rounded-[6px] cursor-pointer text-muted-foreground selected:bg-primary selected:text-primary-foreground"
              >
                <Text class="text-[12px]">{name ?? t("跟随系统")}</Text>
              </Button>
            ))}
          </View>
        </Row>
      </Group>
      <Group title={t("快捷键")}>
        <InfoRow name={t("新建笔记")} value={keymap.label("mod+n")} />
        <Divided>
          <InfoRow name={t("保存")} value={keymap.label("mod+s")} />
        </Divided>
        <Divided>
          <InfoRow name={t("打开设置")} value={keymap.label("mod+,")} />
        </Divided>
        <Divided>
          <InfoRow name={t("查找")} value={keymap.label("mod+f")} />
        </Divided>
        <Divided>
          <InfoRow name={t("替换")} value={keymap.label(replaceKey)} />
        </Divided>
      </Group>
    </>
  );
}

// Appearance

const SCHEMES: [Message, Scheme][] = [
  [msg("跟随系统"), "system"],
  [msg("浅色"), "light"],
  [msg("深色"), "dark"],
];

function AppearancePage(props: { prefs: Preferences }) {
  const prefs = props.prefs;
  const look = prefs.session.look;
  return (
    <>
      <Group title={t("主题")}>
        <Row title={t("配色")} hint={t("界面使用浅色或深色。")}>
          <View class="flex-row shrink-0 p-[2px] gap-[2px] rounded-[8px] bg-background">
            {SCHEMES.map(([label, scheme]) => (
              <Button
                selected={look().scheme === scheme}
                onPress={() => prefs.change({ scheme })}
                class="h-[26px] px-3 items-center justify-center rounded-[6px] cursor-pointer text-muted-foreground selected:bg-primary selected:text-primary-foreground"
              >
                <Text class="text-[12px]">{t(label)}</Text>
              </Button>
            ))}
          </View>
        </Row>
        <Divided>
          <Row title={t("强调色")} hint={t("选中项、按钮和链接使用的颜色。")}>
            <AccentPicker prefs={prefs} />
          </Row>
        </Divided>
      </Group>
      <Group title={t("预览风格")}>
        <View class="p-2 gap-2">
          <PaperGallery look={look()} choose={(id) => prefs.change({ preview_style: id })} />
          <Caption class="px-1 pb-1">{t("“默认”风格跟随应用的界面主题。导出的 PDF 和 HTML 会沿用所选风格。")}</Caption>
        </View>
      </Group>
      <Group title={t("字体")}>
        <Row title={t("界面字体")} hint={t("侧栏、标签页和菜单文字使用的字体。")}>
          <FontPicker prefs={prefs} field="ui_font" label={t("界面字体")} id="ui-font" />
        </Row>
        <Divided>
          <Row title={t("编辑器字体")} hint={t("编辑和预览笔记时使用的字体。")}>
            <FontPicker prefs={prefs} field="editor_font" label={t("编辑器字体")} id="editor-font" />
          </Row>
        </Divided>
      </Group>
      <Group title={t("编辑器")}>
        <Row title={t("字号")} hint={t("预览中的文字会按比例缩放。")}>
          <Stepper
            name={t("字号")}
            shown={`${look().editor_size} px`}
            atMin={look().editor_size <= MIN_SIZE}
            atMax={look().editor_size >= MAX_SIZE}
            step={(d) => prefs.change({ editor_size: look().editor_size + d })}
          />
        </Row>
        <Divided>
          <Row title={t("行距")} hint={t("每一行文字的高度倍数。")}>
            <Stepper
              name={t("行距")}
              shown={look().line_spacing.toFixed(1)}
              atMin={look().line_spacing <= MIN_SPACING}
              atMax={look().line_spacing >= MAX_SPACING}
              step={(d) => prefs.change({ line_spacing: look().line_spacing + d / 10 })}
            />
          </Row>
        </Divided>
        <Divided>
          <Row title={t("显示行号")} hint={t("在编辑区左侧显示行号。")}>
            <Toggle label={t("显示行号")} on={look().line_numbers} change={(on) => prefs.change({ line_numbers: on })} />
          </Row>
        </Divided>
        <Divided>
          <Row title={t("自动换行")} hint={t("长行在编辑区边缘折行。")}>
            <Toggle label={t("自动换行")} on={look().soft_wrap} change={(on) => prefs.change({ soft_wrap: on })} />
          </Row>
        </Divided>
      </Group>
      <Text
        class="p-3 rounded-[8px] bg-card"
        style={{
          fontFamily: appearance.editorFamily(look()) ?? "monospace",
          fontSize: look().editor_size,
          lineHeight: appearance.editorLine(look()),
        }}
      >
        {t("落霞与孤鹜齐飞，秋水共长天一色。The quick brown fox 0123456789")}
      </Text>
    </>
  );
}

function AccentPicker(props: { prefs: Preferences }) {
  const prefs = props.prefs;
  const look = prefs.session.look;
  const shade = (light: number, dark: number) => appearance.hex(colorScheme() === "dark" ? dark : light);
  const chosen = computed(() => look().accent);
  const shown = computed(() => shade(...appearance.accentColors(chosen())));
  const typed = linkedSignal(() => shown());
  const apply = () => {
    if (typed() === shown()) return;
    const color = appearance.parseHex(typed());
    if (color !== null) {
      const preset = ACCENTS.find((a) => a.light === color || a.dark === color);
      prefs.change({ accent: preset?.light ?? color });
    }
    typed.set(shown());
  };
  return (
    <View class="gap-2 items-end">
      <View class="flex-row gap-1">
        {ACCENTS.map(({ name, light, dark }) => {
          const on = () => (chosen() ?? ACCENTS[0].light) === light;
          return (
            <Button
              accessibilityLabel={t(name)}
              tooltip={<Hint label={t(name)} />}
              selected={on()}
              onPress={() => prefs.change({ accent: light })}
              class="w-[26px] h-[26px] items-center justify-center rounded-full cursor-pointer border-2"
              style={{ borderColor: on() ? shade(light, dark) : "transparent" }}
            >
              <View class="w-[18px] h-[18px] rounded-full" style={{ backgroundColor: shade(light, dark) }} />
            </Button>
          );
        })}
      </View>
      <Field
        class="w-[96px]"
        accessibilityLabel={t("自定义强调色")}
        testID="accent-input"
        value={typed()}
        onChange={(e) => typed.set(e.value)}
        onSubmit={apply}
        onBlur={apply}
      />
    </View>
  );
}

const DEFAULT_FONT = "@default";

function FontPicker(props: { prefs: Preferences; field: "ui_font" | "editor_font"; label: string; id: string }) {
  const prefs = props.prefs;
  const monoFirst = props.field === "editor_font";
  const fallback = () => (monoFirst ? t("默认") : t("系统默认"));
  const value = computed(() => prefs.session.look()[props.field]);
  const item = (font: string, group: string): SelectItem => ({ value: font, title: font, group });
  const items = computed<SelectItem[]>(() => {
    const installed = prefs.fonts();
    const current = value();
    const list: SelectItem[] = [
      { value: DEFAULT_FONT, title: fallback(), group: t("通用") },
      ...appearance.GENERIC_FONTS.map(([font, title]) => ({ value: font, title: t(title), group: t("通用") })),
    ];
    if (current && !appearance.isGeneric(current) && !installed.some((font) => font.family === current)) {
      list.push(item(current, t("通用")));
    }
    const groups: [boolean, string][] = monoFirst
      ? [[true, t("等宽字体")], [false, t("其他字体")]]
      : [[false, t("已安装字体")], [true, t("等宽字体")]];
    for (const [mono, group] of groups) {
      for (const font of installed) if (font.monospaced === mono) list.push(item(font.family, group));
    }
    return list;
  });
  return (
    <Select
      testID={props.id}
      accessibilityLabel={props.label}
      items={items()}
      value={value() || DEFAULT_FONT}
      onChange={(e) => {
        if (e.value) prefs.change({ [props.field]: e.value === DEFAULT_FONT ? "" : e.value });
      }}
      searchable
      searchPlaceholder={t("搜索字体")}
      searchAccessibilityLabel={t("搜索字体")}
      align="end"
      offset={4}
      class="w-[220px] shrink-0"
      popupClass="w-[260px] max-h-[320px] rounded-lg border border-border bg-popover text-popover-foreground shadow-lg overflow-hidden"
      searchClass="m-1.5 px-2 py-1.5 rounded-md bg-background text-[13px] text-foreground"
      listClass="p-1"
      groupClass="px-2 pt-2 pb-1 text-[11px] text-muted-foreground"
      itemClass="px-2 h-[28px] justify-center rounded-md text-[13px] focus:bg-muted selected:text-primary"
      empty={<Caption class="p-3">{t("没有找到字体")}</Caption>}
      renderItem={(entry) => (
        <Text
          class="truncate"
          style={entry.value === DEFAULT_FONT ? undefined : { fontFamily: appearance.cssFamily(entry.value) }}
        >
          {entry.title}
        </Text>
      )}
      trigger={
        <View class="h-[30px] px-2 gap-2 flex-row items-center rounded-[6px] border border-input bg-background cursor-pointer">
          <Text class="flex-1 truncate text-[13px]">{appearance.fontTitle(value(), fallback())}</Text>
          <View class="text-muted-foreground">
            <Icon of={icons.chevron} size={14} />
          </View>
        </View>
      }
    />
  );
}

// Vault

function VaultPage(props: { prefs: Preferences }) {
  const prefs = props.prefs;
  const { session } = prefs;
  const notes = computed(() => notesIn(session.items()).length);
  const field = (label: string, key: S3Field, masked = false, placeholder = "") => (
    <View class="min-w-0 gap-1">
      <Caption>{label}</Caption>
      <Field
        class="w-full"
        masked={masked}
        placeholder={placeholder}
        accessibilityLabel={label}
        testID={`s3-${label}`}
        value={prefs.draft()[key] ?? ""}
        onChange={(e) => prefs.edit({ [key]: e.value })}
      />
    </View>
  );
  const pair = (left: JSX.Element, right: JSX.Element) => (
    <View class="flex-row gap-3">
      <View class="flex-1 min-w-0">{left}</View>
      <View class="flex-1 min-w-0">{right}</View>
    </View>
  );

  return (
    <>
      <Group title={t("本地仓库")}>
        <View class="p-3 gap-3">
          <View class="gap-1" selectable>
            <Text class="text-[13px]">{session.vault()}</Text>
            <Caption>{t("共 {0} 篇笔记", notes())}</Caption>
          </View>
          <View class="flex-row flex-wrap gap-2">
            <PlainButton label={t("选择文件夹…")} onPress={() => session.openVault()} />
            <PlainButton label={t("在文件管理器中打开")} onPress={() => session.openExternal(session.vault())} />
            <PlainButton label={t("复制路径")} onPress={() => session.copy(session.vault())} />
            <PlainButton
              label={t("恢复默认位置")}
              disabled={session.vault() === defaultVault}
              onPress={() => session.switchVault(defaultVault)}
            />
          </View>
        </View>
      </Group>
      <Group title={t("S3 存储")}>
        <View class="p-3 gap-3">
          {field("Endpoint", "endpoint")}
          {pair(field("Bucket", "bucket"), field("Region", "region"))}
          {pair(field("Access Key", "access_key"), field("Secret Key", "secret_key", true))}
          {pair(
            field(t("前缀"), "prefix", false, t("可选")),
            field("User-Agent", "user_agent", false, t("可选，留空使用默认值")),
          )}
        </View>
        <Divided>
          <Row title={t("路径风格访问")} hint={t("MinIO 等自建服务通常需要开启。")}>
            <Toggle label={t("路径风格访问")} on={prefs.draft().path_style} change={(on) => prefs.edit({ path_style: on })} />
          </Row>
        </Divided>
        <Divided>
          <Row title={t("保存后自动上传")} hint={t("每次保存笔记时上传到 S3。")}>
            <Toggle label={t("保存后自动上传")} on={prefs.autoUpload()} change={(on) => prefs.autoUpload.set(on)} />
          </Row>
        </Divided>
        <Divided>
          <View class="p-3 flex-row items-center gap-2">
            <Caption class="flex-1">{prefs.message()}</Caption>
            <IconButton
              primary
              icon={icons.connect}
              label={t("测试连接")}
              onPress={() =>
                prefs.run(t("正在连接…"), async (config) => {
                  const objects = await s3.listObjects(config);
                  prefs.remote.set(objects.map(s3.describe));
                  return t("连接成功，{0} 个对象", objects.length);
                })
              }
            />
            <IconButton
              primary
              icon={icons.upload}
              label={t("备份到 S3")}
              onPress={() =>
                prefs.run(t("正在备份到 S3…"), async (config) => {
                  if (!(await session.flush())) return session.status();
                  return t("已备份 {0} 篇笔记", await backupVault(session.vault(), config));
                })
              }
            />
            <IconButton
              primary
              icon={icons.download}
              label={t("从 S3 恢复")}
              onPress={() =>
                prefs.run("", async (config) => {
                  const root = session.vault();
                  const answer = await AlertDialog.show({
                    title: t("从 S3 恢复"),
                    description: t("远程对象会写入当前仓库，同名文件将被覆盖。"),
                    actions: [
                      { id: "cancel", label: t("取消"), role: "cancel" },
                      { id: "restore", label: t("恢复") },
                    ],
                  }).catch(() => null);
                  if (answer?.action !== "restore") return null;
                  prefs.tell(t("正在从 S3 恢复…"));
                  try {
                    return t("已恢复 {0} 个对象", await restoreVault(root, config));
                  } finally {
                    await session.reload(root);
                  }
                })
              }
            />
            <IconButton
              primary
              icon={icons.save}
              label={t("保存设置")}
              onPress={async () => {
                const saved = await session.updateSettings({ s3: prefs.draft(), auto_upload: prefs.autoUpload() });
                prefs.tell(saved ? t("设置已保存") : session.status());
              }}
            />
          </View>
        </Divided>
      </Group>
    </>
  );
}

// About

const SYSTEMS: Record<string, string> = { linux: "Linux", macos: "macOS", windows: "Windows" };

function AboutPage() {
  const info = appInfo();
  const version = () => t("版本 {0}", info.version ?? manifest.version) + (info.development ? t("（开发版）") : "");
  return (
    <>
      <View class="flex-row items-center gap-4">
        <View class="w-[56px] h-[56px] shrink-0 items-center justify-center rounded-[14px] bg-primary text-primary-foreground">
          <Icon of={icons.preview} size={28} />
        </View>
        <View class="gap-1">
          <Text class="text-[20px] font-semibold">{t("时光笔记")}</Text>
          <Caption>{version()}</Caption>
          <Caption>{t("本地优先的 Markdown 笔记软件，支持 S3 备份。")}</Caption>
        </View>
      </View>
      <Group title={t("运行环境")}>
        <InfoRow name={t("系统")} value={`${SYSTEMS[process.platform] ?? process.platform} ${process.arch}`} />
        <Divided>
          <InfoRow name={t("界面框架")} value={t("NSH 0.11（QuickJS）")} />
        </Divided>
        <Divided>
          <InfoRow name={t("图标")} value={t("Lucide（ISC / MIT）")} />
        </Divided>
      </Group>
    </>
  );
}

// Building blocks

function Page(props: { children: JSX.Element }) {
  return (
    <Scroll class="flex-1">
      <View class="px-6 pb-6 gap-5">{props.children}</View>
    </Scroll>
  );
}

function Group(props: { title: string; children: JSX.Element }) {
  return (
    <View class="gap-2">
      <Text class="text-[13px] font-semibold text-muted-foreground">{props.title}</Text>
      <View class="rounded-[8px] border border-border bg-card">{props.children}</View>
    </View>
  );
}

function Divided(props: { children: JSX.Element }) {
  return <View class="border-t border-border">{props.children}</View>;
}

function Caption(props: { class?: string; children: JSX.Element }) {
  return <Text class={`text-[12px] text-muted-foreground ${props.class ?? ""}`}>{props.children}</Text>;
}

function Row(props: { title: string; hint: string; children: JSX.Element }) {
  return (
    <View class="px-3 py-[10px] gap-4 flex-row items-center justify-between">
      <View class="flex-1 min-w-0 gap-[2px]">
        <Text class="text-[13px]">{props.title}</Text>
        <Caption>{props.hint}</Caption>
      </View>
      {props.children}
    </View>
  );
}

function InfoRow(props: { name: string; value: string }) {
  return (
    <View class="px-3 py-2 flex-row justify-between gap-4">
      <Text class="text-[13px]">{props.name}</Text>
      <Text class="text-[13px] text-muted-foreground">{props.value}</Text>
    </View>
  );
}

function Stepper(props: { name: string; shown: string; atMin: boolean; atMax: boolean; step: (delta: number) => void }) {
  return (
    <View class="flex-row shrink-0 items-center rounded-[6px] border border-input bg-background">
      <IconButton icon={icons.minus} label={t("减小{0}", props.name)} disabled={props.atMin} onPress={() => props.step(-1)} />
      <Text class="w-[52px] text-center text-[13px]">{props.shown}</Text>
      <IconButton icon={icons.plus} label={t("增大{0}", props.name)} disabled={props.atMax} onPress={() => props.step(1)} />
    </View>
  );
}

function Toggle(props: { label: string; on: boolean; change: (on: boolean) => void }) {
  return (
    <Switch
      accessibilityLabel={props.label}
      checked={props.on}
      onChange={(e) => props.change(e.checked)}
      class="shrink-0 cursor-pointer"
      trackClass="w-[36px] h-[20px] p-[2px] rounded-full bg-muted-foreground/50 checked:bg-primary transition-colors"
      thumbClass="w-[16px] h-[16px] rounded-full bg-white checked:translate-x-[16px] transition-transform"
    />
  );
}

function Field(props: InputProps) {
  return (
    <Input
      {...props}
      class={`h-[30px] px-2 text-[13px] rounded-[6px] border border-input focus:border-primary bg-background text-foreground ${props.class ?? ""}`}
    />
  );
}

function PlainButton(props: { label: string; disabled?: boolean; onPress: () => unknown }) {
  return (
    <Button
      onPress={() => void props.onPress()}
      disabled={props.disabled}
      class="h-[30px] px-3 items-center justify-center rounded-[6px] cursor-pointer border border-input bg-background hover:bg-sidebar-accent disabled:opacity-40"
    >
      <Text class="text-[13px]">{props.label}</Text>
    </Button>
  );
}
