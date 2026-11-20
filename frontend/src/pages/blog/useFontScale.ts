import { useMemo, useState } from "react";

import {
  DEFAULT_FONT_SCALE,
  FONT_SCALE_STEPS,
  type FontScaleKey,
} from "./blogUi";

export function useFontScale(initialScale: FontScaleKey = "default") {
  const [fontScale, setFontScale] = useState<FontScaleKey>(initialScale);

  const fontScaleIndex = useMemo(
    () => FONT_SCALE_STEPS.indexOf(fontScale),
    [fontScale],
  );

  const changeFontScale = (direction: "down" | "reset" | "up") => {
    if (direction === "reset") {
      setFontScale(DEFAULT_FONT_SCALE);
      return;
    }

    const nextIndex =
      direction === "down"
        ? Math.max(0, fontScaleIndex - 1)
        : Math.min(FONT_SCALE_STEPS.length - 1, fontScaleIndex + 1);

    setFontScale(FONT_SCALE_STEPS[nextIndex]);
  };

  return {
    fontScale,
    fontScaleIndex,
    changeFontScale,
    isDefaultScale: fontScale === DEFAULT_FONT_SCALE,
  };
}
