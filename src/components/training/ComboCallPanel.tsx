/**
 * 🎙 콤보 구령 — 복싱 타이머 화면의 두 번째 칸 (2026-12-31 · 문서 110). 이 칸을 여는 사람만 받는다(BoxingTimerSheet 에서 따로 받기).
 *   고른 것 · 내 콤보 · 라운드(타이머 설정과 따로) · 기록은 이 기기에만 둔다(lib/comboStore).
 */
import { useCallback, useEffect, useState } from "react";
import { settingsLine, type TimerSettings } from "@/lib/boxingTimer";
import { MINE_MAX, comboLine, normalizeMine, type Combo, type ComboOptions } from "@/lib/comboCall";
import { toast } from "sonner";
import type { ComboLog } from "@/lib/comboSession";
import { restCoach } from "@/lib/coachVoice";
import { addLog, loadCombo, loadComboTimer, loadLog, loadMine, saveCombo, saveComboTimer, saveMine, type ComboRoutine } from "@/lib/comboStore";
import ComboCallRunner from "./ComboCallRunner";
import ComboCallSetup from "./ComboCallSetup";

const ComboCallPanel = ({
  runKey,
  onStart,
  onEdit,
  onLine,
}: {
  /** 달리는 중이면 시작한 때 — 콤보 차례의 씨앗으로도 쓴다 */
  runKey: number | null;
  onStart: () => void;
  onEdit: () => void;
  /** 맨 위 제목 밑에 보일 한 줄 */
  onLine: (text: string) => void;
}) => {
  const [o, setO] = useState<ComboOptions>(loadCombo);
  const [mine, setMine] = useState<Combo[]>(loadMine);
  const [s, setS] = useState<TimerSettings>(loadComboTimer);
  const [log, setLog] = useState<ComboLog[]>(loadLog);
  const [setupTab, setSetupTab] = useState<"quick" | "custom" | "saved">("quick");
  const onLog = useCallback((x: ComboLog) => setLog(addLog(x)), []);
  const line = `${comboLine(o)} · ${settingsLine(s)}`;
  useEffect(() => onLine(line), [line, onLine]);
  useEffect(() => () => restCoach(), []);

  const applyRoutine = (routine: ComboRoutine) => {
    let options = { ...routine.o, off: [...routine.o.off] };
    if (options.menu === "mine") {
      const codes = [...new Set([...mine, ...routine.mine].map((c) => c.moves.join("")))];
      if (codes.length > MINE_MAX) {
        toast.error("내 콤보 보관함이 가득 찼어요. 안 쓰는 콤보를 뺀 뒤 불러 주세요");
        return;
      }
      const merged = normalizeMine(codes);
      const selected = new Set(routine.mine.map((c) => c.id));
      options = { ...options, off: merged.filter((c) => !selected.has(c.id)).map((c) => c.id) };
      setMine(merged);
      saveMine(merged);
    }
    const timer = { ...routine.s };
    setO(options);
    saveCombo(options);
    setS(timer);
    saveComboTimer(timer);
  };

  if (runKey != null) return <ComboCallRunner key={runKey} o={o} mine={mine} s={s} seed={runKey} onEdit={onEdit} onSave={() => { setSetupTab("saved"); onEdit(); }} onLog={onLog} />;
  return (
    <ComboCallSetup
      o={o}
      setO={(v) => {
        setO(v);
        saveCombo(v);
        saveComboTimer(s);
      }}
      mine={mine}
      setMine={(v) => {
        setMine(v);
        saveMine(v);
      }}
      s={s}
      setS={(v) => {
        setS(v);
        saveComboTimer(v);
      }}
      log={log}
      initialTab={setupTab}
      onRoutine={applyRoutine}
      onStart={() => { saveCombo(o); saveComboTimer(s); setSetupTab("quick"); onStart(); }}
    />
  );
};

export default ComboCallPanel;
