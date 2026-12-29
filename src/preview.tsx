// The preview's controls: its style, chosen here or in settings, and export.
import { t } from "./i18n";
import { colorScheme, computed, Text, View } from "nsh";
import { Button, Menu, MenuItem } from "nsh/base";
import type { Look } from "./appearance";
import { type ExportFormat, exporting, exportNote, FORMATS } from "./export";
import { Hint, Icon, icons } from "./icons";
import { chosenPaper, PAPER_CHOICES, type Paper, paperFont, paperFor } from "./paper";
import type { Session } from "./session";

const POPUP = "min-w-[170px] p-1 rounded-lg border border-border bg-popover text-popover-foreground shadow-lg";
const ITEM = "h-[30px] px-2 gap-2 flex-row items-center rounded-md cursor-pointer focus:bg-muted hover:bg-muted disabled:opacity-40";
const TRIGGER = "h-[28px] flex-row items-center justify-center rounded-[6px] cursor-pointer hover:opacity-70";

function scheme(look: Look): "light" | "dark" {
  return look.scheme === "system" ? (colorScheme() === "dark" ? "dark" : "light") : look.scheme;
}

const swatch = (look: Look, id: string) => paperFor(look, scheme(look), id);

function Dot(props: { paper: Paper; size: number }) {
  return (
    <View
      class="shrink-0 rounded-full items-center justify-center border"
      style={{ width: props.size, height: props.size, backgroundColor: props.paper.bg, borderColor: props.paper.accent }}
    >
      <View class="w-[50%] h-[50%] rounded-full" style={{ backgroundColor: props.paper.accent }} />
    </View>
  );
}

const EXPORT_HINTS: Record<ExportFormat, string> = { md: ".md", pdf: ".pdf", html: ".html" };

/** The bar at the top right of the preview. */
export function PreviewTools(props: { session: Session; paper: Paper }) {
  const session = props.session;
  const choose = (id: string) => session.updateSettings({ look: { ...session.look(), preview_style: id } });
  return (
    <View testID="preview-tools" class="h-[36px] shrink-0 pl-3 pr-3 pt-1 gap-1 flex-row items-center justify-end">
      <Menu
        align="end"
        offset={4}
        popupClass={POPUP}
        trigger={
          <View
            testID="style-menu"
            accessibilityLabel={t("预览风格")}
            tooltip={<Hint label={t("预览风格")} placement="bottom" />}
            class={`${TRIGGER} px-2 gap-[6px]`}
          >
            <Dot paper={props.paper} size={14} />
            <Text class="text-[12px]" style={{ color: props.paper.muted }}>{t(props.paper.name)}</Text>
            <Icon of={icons.chevron} size={12} tint={props.paper.muted} />
          </View>
        }
      >
        {PAPER_CHOICES.map(({ id, name }) => (
          <MenuItem
            testID={`style:${id}`}
            role="menuitemradio"
            checked={props.paper.id === id}
            onSelect={() => void choose(id)}
            class={ITEM}
          >
            <Dot paper={swatch(session.look(), id)} size={14} />
            <Text class="flex-1 text-[13px]">{t(name)}</Text>
            <If when={props.paper.id === id}>
              <View class="text-primary">
                <Icon of={icons.check} size={14} />
              </View>
            </If>
          </MenuItem>
        ))}
      </Menu>
      <Menu
        align="end"
        offset={4}
        popupClass={POPUP}
        class={exporting() ? "opacity-40" : ""}
        trigger={
          <View
            testID="export-menu"
            accessibilityLabel={t("导出")}
            tooltip={<Hint label={exporting() ? t("正在导出…") : t("导出")} placement="bottom" />}
            class={`${TRIGGER} w-[28px]`}
          >
            <Icon of={icons.export} size={16} tint={props.paper.muted} />
          </View>
        }
      >
        {FORMATS.map(({ id, name }) => (
          <MenuItem disabled={exporting()} onSelect={() => void exportNote(session, id)} class={ITEM}>
            <Text class="flex-1 text-[13px]">{t("导出为 {0}", name)}</Text>
            <Text class="text-[11px] text-muted-foreground">{EXPORT_HINTS[id]}</Text>
          </MenuItem>
        ))}
      </Menu>
    </View>
  );
}

/** Every style as a small sample page, for settings. */
export function PaperGallery(props: { look: Look; choose: (id: string) => void }) {
  const chosen = computed(() => chosenPaper(props.look)?.id ?? "default");
  return (
    <View class="flex-row flex-wrap gap-2">
      {PAPER_CHOICES.map(({ id, name }) => {
        const paper = computed(() => swatch(props.look, id));
        const bar = (width: number, color: () => string, height = 3) => (
          <View class="rounded-full" style={{ width, height, backgroundColor: color() }} />
        );
        return (
          <Button
            testID={`paper:${id}`}
            accessibilityLabel={t("预览风格：{0}", t(name))}
            selected={chosen() === id}
            onPress={() => props.choose(id)}
            class="w-[124px] p-[3px] gap-1 items-stretch rounded-[9px] cursor-pointer border-2 border-transparent hover:border-input selected:border-primary selected:hover:border-primary text-muted-foreground selected:text-foreground"
          >
            <View
              class="px-3 py-[8px] gap-[5px] rounded-[6px] border"
              style={{ backgroundColor: paper().bg, borderColor: paper().line }}
            >
              <Text
                class="text-[13px] font-bold"
                style={{
                  color: paper().heading,
                  fontFamily: paperFont(props.look, paper()),
                  textAlign: paper().centered ? "center" : "left",
                  lineHeight: 16,
                }}
              >
                {t("标题 Aa")}
              </Text>
              {bar(44, () => paper().accent, 4)}
              {bar(88, () => paper().muted)}
              {bar(64, () => paper().muted)}
            </View>
            <Text class="text-center text-[12px]">{t(name)}</Text>
          </Button>
        );
      })}
    </View>
  );
}
