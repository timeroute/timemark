// The find and replace bar over the open note.
import { t } from "./i18n";
import { keymap, platform, Text, View } from "nsh";
import { Input } from "nsh/base";
import { IconButton, icons } from "./icons";

/** macOS keeps Cmd+H for Hide. Replace is Cmd+Option+F there. */
export const replaceKey = platform.os === "macos" || platform.os === "ios" ? "mod+alt+f" : "mod+h";

export function FindBar(props: {
  query: string;
  replacement: string;
  replace: boolean;
  caseSensitive: boolean;
  count: number;
  current: number | null;
  canReplace: boolean;
  onQuery: (value: string) => void;
  onReplacement: (value: string) => void;
  onCase: () => void;
  onNext: () => void;
  onPrev: () => void;
  onReplace: () => void;
  onReplaceAll: () => void;
  onToggleReplace: () => void;
  onClose: () => void;
}) {
  keymap.bind("escape", () => props.onClose(), { when: "always", overFocused: true });
  const label = () => {
    if (!props.query) return "";
    if (!props.count) return t("无结果");
    return t("{0}/{1}", (props.current ?? 0) + 1, props.count);
  };
  return (
    <View
      testID="find-bar"
      class="shrink-0 border-b border-border bg-card px-3 py-2 gap-2"
      onKeyDown={(event) => {
        if (event.key === "Enter" && event.modifiers.shift) props.onPrev();
      }}
    >
      <View class="flex-row items-center gap-1">
        <Input
          testID="find-input"
          value={props.query}
          placeholder={t("查找")}
          accessibilityLabel={t("查找")}
          autoFocus
          selectTextOnFocus
          submitBehavior="submit"
          onChange={(event) => props.onQuery(event.value)}
          onSubmit={() => props.onNext()}
          class="flex-1 h-[28px] px-2 rounded-[6px] border border-border bg-background"
        />
        <Text testID="find-count" class="w-[64px] text-[12px] text-muted-foreground text-center">
          {label()}
        </Text>
        <IconButton testID="find-case" icon={icons.case} label={t("区分大小写")} selected={props.caseSensitive} onPress={props.onCase} />
        <IconButton testID="find-prev" icon={icons.up} label={t("上一个")} onPress={props.onPrev} />
        <IconButton testID="find-next" icon={icons.down} label={t("下一个")} onPress={props.onNext} />
        <IconButton testID="find-replace-toggle" icon={icons.replace} label={t("替换")} selected={props.replace} onPress={props.onToggleReplace} />
        <IconButton testID="find-close" icon={icons.close} label={t("关闭查找")} onPress={props.onClose} />
      </View>
      <If when={props.replace}>
        <View class="flex-row items-center gap-1">
          <Input
            testID="replace-input"
            value={props.replacement}
            placeholder={t("替换为")}
            accessibilityLabel={t("替换为")}
            submitBehavior="submit"
            onChange={(event) => props.onReplacement(event.value)}
            onSubmit={() => props.onReplace()}
            class="flex-1 h-[28px] px-2 rounded-[6px] border border-border bg-background"
          />
          <View
            testID="replace-one"
            accessibilityLabel={t("替换")}
            class={`h-[28px] px-2 justify-center rounded-[6px] cursor-pointer hover:bg-muted ${props.canReplace ? "" : "opacity-40"}`}
            onPress={() => props.canReplace && props.onReplace()}
          >
            <Text class="text-[12px]">{t("替换")}</Text>
          </View>
          <View
            testID="replace-all"
            accessibilityLabel={t("全部替换")}
            class={`h-[28px] px-2 justify-center rounded-[6px] cursor-pointer hover:bg-muted ${props.canReplace ? "" : "opacity-40"}`}
            onPress={() => props.canReplace && props.onReplaceAll()}
          >
            <Text class="text-[12px]">{t("全部替换")}</Text>
          </View>
        </View>
      </If>
    </View>
  );
}
