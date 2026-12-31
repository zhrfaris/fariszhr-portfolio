"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

const key = "studio.surface";
type Theme = "corkboard" | "cutting-mat";
const defaultTheme = (): Theme => "corkboard";
const change = "studio:surface";

// Runs before the first Studio element is painted. The preference lives only
// on this layout. The two native dialogs are portalled into the same document.
const bootstrap = `(function(root){
  var value;
  try { value=localStorage.getItem("${key}") }
  catch { try { value=sessionStorage.getItem("${key}") } catch {} }
  if(value==="cutting-mat") root.dataset.surface=value;
})(document.currentScript.parentElement)`;

function root() {
  return document.querySelector<HTMLElement>(".studio-root");
}

function current(): Theme {
  return root()?.dataset.surface === "cutting-mat" ? "cutting-mat" : "corkboard";
}

function subscribe(update: () => void) {
  window.addEventListener(change, update);
  return () => window.removeEventListener(change, update);
}

let memory: Theme | undefined;

function apply(value: Theme) {
  const element = root();
  if (!element || value === current()) return;
  element.dataset.surface = value;
  window.dispatchEvent(new Event(change));
}

function select(value: Theme) {
  if (value === current()) return;
  memory = value;
  try { localStorage.setItem(key, value); memory = undefined; }
  catch {
    try { sessionStorage.setItem(key, value); } catch { /* Volatile session. */ }
  }
  apply(value);
}

export function StudioPreference() {
  useLayoutEffect(() => {
    function restore() {
      let stored;
      try { stored = localStorage.getItem(key); }
      catch {
        try { stored = sessionStorage.getItem(key); } catch { /* Volatile session. */ }
      }
      apply(memory ?? (stored === "cutting-mat" ? stored : defaultTheme()));
    }
    restore();
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  return <script dangerouslySetInnerHTML={{ __html: bootstrap }} />;
}

export function ThemePicker({ location }: { location: "home" | "footer" | "hall" }) {
  const active = useSyncExternalStore(subscribe, current, defaultTheme);
  const cork = active === "corkboard";
  return (
    <div className={`studio-picker studio-picker-${location}`} role="group" aria-label="Studio theme">
      {location !== "footer" && (["corkboard", "cutting-mat"] as const).map(theme => (
        <button key={theme} type="button" data-material={theme}
          aria-label={theme === "corkboard" ? "Corkboard" : "Cutting Mat"}
          aria-pressed={theme === active} onClick={() => select(theme)} />
      ))}
      {location !== "home" && (
        <button type="button" data-material="toggle"
          aria-label={cork ? "Switch to Cutting Mat" : "Switch to Corkboard"}
          onClick={() => select(cork ? "cutting-mat" : "corkboard")} />
      )}
    </div>
  );
}
