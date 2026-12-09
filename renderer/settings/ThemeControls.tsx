import { resolveMode, variantOptions } from "../../shared/theme";
import type { Settings } from "../../shared/settings";
import { Dropdown } from "../components/common/Dropdown";
import { Field } from "../components/common/Field";
import { Switch } from "../components/common/Switch";
import { useSettings } from "../hooks/useSettings";
import { useSystemDark } from "../theme/useTheme";
import { modeFromSwitch, modeFromSystemToggle, patchForVariant, selectedVariant } from "./themeControlsModel";

/** Dark mode, follow system, and the theme for each mode. Used in Settings and in the header's Appearance panel. */
export function ThemeControls({ compact }: { compact?: boolean }) {
  const [settings, update] = useSettings();
  const systemDark = useSystemDark();
  const mode = resolveMode(settings.mode, systemDark);
  const options = variantOptions();
  const save = (patch: Partial<Settings>) => { update(patch).catch((e: unknown) => console.error("Could not save settings:", e)); };
  const hint = (text: string) => (compact ? undefined : text);
  const labelOf = (key: string) => options.find((o) => o.value === key)?.label ?? key;
  const light = selectedVariant(settings, "light");
  const dark = selectedVariant(settings, "dark");

  return (
    <div className={`settings-theme-controls ${compact ? "is-compact" : ""}`.trim()}>
      <Field label="Dark mode" hint={settings.mode === "system" ? hint("Follows your system. Turn off Follow system to choose.") : undefined}>
        <Switch label="Dark mode" checked={mode === "dark"} disabled={settings.mode === "system"}
          onChange={(on) => save({ mode: modeFromSwitch(on) })} />
      </Field>
      <Field label="Follow system" hint={hint("Uses your operating system's light or dark setting.")}>
        <Switch label="Follow system" checked={settings.mode === "system"}
          onChange={(on) => save({ mode: modeFromSystemToggle(on, systemDark) })} />
      </Field>
      <Field label="Light theme">
        <Dropdown label="Light theme" options={options} selected={light} buttonText={labelOf(light)}
          onSelect={(k) => save(patchForVariant("light", k))} />
      </Field>
      <Field label="Dark theme">
        <Dropdown label="Dark theme" options={options} selected={dark} buttonText={labelOf(dark)}
          onSelect={(k) => save(patchForVariant("dark", k))} />
      </Field>
    </div>
  );
}
