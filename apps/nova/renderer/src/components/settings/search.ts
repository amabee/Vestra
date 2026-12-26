import { createContext, useContext } from "react";
export const SettingsSearchContext = createContext("");
/** The heading a row sits under, so searching "sorting" finds its rows. */
export const SettingsGroupContext = createContext("");
export function useSettingMatch(label: string, description = "") {
  const search = useContext(SettingsSearchContext).trim().toLowerCase();
  const group = useContext(SettingsGroupContext);
  return (
    !search || `${group} ${label} ${description}`.toLowerCase().includes(search)
  );
}
