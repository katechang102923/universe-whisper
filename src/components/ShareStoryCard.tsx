"use client";

import Image from "next/image";
import { SHARE_TEMPLATES, type ShareTemplateKey } from "@/lib/shareStory";

export type { ShareTemplateKey };

/** 三款分享模板小圖預覽選擇器（全部免費，預設深夜星語）。 */
export function ShareTemplatePicker({
  value,
  onChange,
}: {
  value: ShareTemplateKey;
  onChange: (key: ShareTemplateKey) => void;
}) {
  return (
    <div>
      <p className="text-sm font-medium tracking-[0.12em] text-[#dcc08d]">選擇模板</p>
      <div className="mt-3 grid grid-cols-3 gap-3" role="radiogroup" aria-label="分享圖模板">
        {SHARE_TEMPLATES.map((tpl) => (
          <button
            key={tpl.key}
            type="button"
            role="radio"
            aria-checked={value === tpl.key}
            onClick={() => onChange(tpl.key)}
            className={`min-h-[44px] overflow-hidden rounded-[8px] border-2 text-center transition active:scale-95 ${
              value === tpl.key ? "border-[#c9a86a]" : "border-white/15 hover:border-[#c9a86a]/60"
            }`}
          >
            <Image src={tpl.image} alt="" aria-hidden="true" width={240} height={160} sizes="120px" className="block h-16 w-full object-cover sm:h-20" loading="lazy" />
            <span className={`block py-1.5 text-sm font-medium ${value === tpl.key ? "text-[#dcc08d]" : "text-moon/80"}`}>
              {tpl.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

