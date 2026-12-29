import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api, send } from "../lib/api";
import { useAuth } from "../lib/auth";
import { isLeveraged } from "../lib/labPrefill";
import { withLeverage } from "../lib/runLabel";
import type { Mix, SavedMix } from "../lib/types";

type NamedMix = Pick<SavedMix, "name" | "holdings">;
type Write =
  | { method: "DELETE"; id: string }
  | { method: "POST"; body: NamedMix }
  | { method: "PUT"; id: string; updatedAt: string; body: NamedMix };

export function useSavedMixes(enabled = true) {
  const { me } = useAuth();
  const client = useQueryClient();
  const queryKey = ["mixes", me?.id];
  const list = useQuery({
    queryKey, enabled: enabled && !!me, queryFn: () => api<SavedMix[]>("/mixes"),
  });
  const write = useMutation({
    mutationFn: async (op: Write) => {
      if (op.method === "DELETE") {
        await send<void>(`/mixes/${op.id}`, op.method);
        return null;
      }
      const path = op.method === "POST" ? "/mixes"
        : `/mixes/${op.id}?${new URLSearchParams({ updated_at: op.updatedAt })}`;
      return send<SavedMix>(path, op.method, op.body);
    },
    onError: () => { client.invalidateQueries({ queryKey }); },
    onSuccess: (saved, op) => {
      client.setQueryData<SavedMix[]>(queryKey, (all = []) => {
        const others = op.method === "POST" ? all : all.filter((m) => m.id !== op.id);
        return saved ? [...others, saved] : others;
      });
      client.invalidateQueries({ queryKey });
    },
  });
  return { list, write };
}

type Library = ReturnType<typeof useSavedMixes>;

interface Editor {
  target?: SavedMix;
  edited: boolean;
  holdings: Mix["holdings"];
  valid: boolean;
  pick: (mix: SavedMix | null, action?: "select" | "save") => void;
}

/** Without run permission the list and confirmed deletion still work. */
export function SavedMixes({ library: { list, write }, editor, checking, leveragedSymbols }: {
  library: Library;
  leveragedSymbols?: string[];
  editor?: Editor;
  checking?: boolean;
}) {
  const [action, setAction] = useState<"create" | "rename" | null>(null);
  const [name, setName] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  const mixes = list.data ?? [];
  const available = mixes.filter((m) => !m.unavailable_reason);
  const label = (m: SavedMix) => withLeverage(m.name, isLeveraged(m.holdings, leveragedSymbols));
  const target = editor?.target;
  const canSave = editor?.valid && (action !== "rename" || (target && !editor.edited));

  // A pending write disables the fieldset, which takes focus away on a name clash.
  useEffect(() => {
    if (write.error) nameInput.current?.focus();
  }, [write.error]);

  function reset() {
    setAction(null);
    setNotice("");
    write.reset();
  }

  function remove(mix: SavedMix) {
    if (!confirm(`Delete “${mix.name}”? Past backtests will keep their own copies.`)) return;
    reset();
    write.mutate({ method: "DELETE", id: mix.id }, {
      onSuccess: () => {
        if (target?.id === mix.id) editor?.pick(null);
        setNotice(`Deleted “${mix.name}”.`);
      },
    });
  }

  function save() {
    if (!editor || !canSave || write.isPending) return;
    const title = action ? name.trim() : target?.name;
    if (!title || (action !== "create" && !target)) return;
    const body = { name: title, holdings: editor.holdings };
    setNotice("");
    write.mutate(target && action !== "create"
      ? { method: "PUT", id: target.id, updatedAt: target.updated_at, body }
      : { method: "POST", body }, {
      onSuccess: (saved) => {
        if (!saved) return;
        editor.pick(saved, "save");
        setAction(null);
        setNotice(`Saved “${saved.name}”.`);
      },
    });
  }

  return (
    <fieldset className="saved-mixes" disabled={write.isPending || checking}>
      {list.isLoading && <p role="status">Loading saved mixes…</p>}
      {list.error && <p role="alert" className="error">Couldn't load saved mixes.{" "}
        <button type="button" className="link" onClick={() => list.refetch()}>Retry</button>
      </p>}
      {editor && available.length > 0 && (
        <label>Saved mixes
          <select value={target?.id ?? ""} onChange={(e) => {
            reset();
            editor.pick(available.find((m) => m.id === e.target.value) ?? null);
          }}>
            <option value="">Unsaved mix</option>
            {available.map((m) => <option key={m.id} value={m.id}>{label(m)}</option>)}
          </select>
        </label>
      )}
      {editor && target && editor.edited && (
        <p className="small sec">Unsaved changes. This run will show the weights until you save.</p>
      )}
      {editor && (action ? (
        <>
          <label>Mix name
            <input ref={nameInput} autoFocus value={name} onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
                if (e.key === "Enter" || e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.key === "Enter") save();
                  else reset();
                }
              }} />
          </label>
          <div className="chips">
            <button type="button" disabled={!name.trim() || !canSave} onClick={save}>
              {action === "rename" ? "Save name" : "Save"}
            </button>
            <button type="button" className="ghost" onClick={reset}>Cancel</button>
          </div>
        </>
      ) : (
        <div className="chips">
          {target && editor.edited && (
            <button type="button" disabled={!editor.valid} onClick={save}>Save changes</button>
          )}
          <button type="button" className="ghost" disabled={!editor.valid} onClick={() => {
            reset();
            setName("");
            setAction("create");
          }}>{target ? "Save as new" : "Save mix"}</button>
          {target && !editor.edited && (
            <button type="button" className="ghost" onClick={() => {
              reset();
              setName(target.name);
              setAction("rename");
            }}>Rename</button>
          )}
          {target && <button type="button" className="ghost danger-text"
            onClick={() => remove(target)}>Delete mix</button>}
        </div>
      ))}
      {mixes.filter((m) => !editor || m.unavailable_reason).map((m) => (
        <div className="spread mix-summary" key={m.id}>
          <p className="small"><strong>{label(m)}</strong> · {m.unavailable_reason ?? "Backtests disabled"}</p>
          <button type="button" className="ghost danger-text" aria-label={`Delete ${m.name}`}
            onClick={() => remove(m)}>Delete</button>
        </div>
      ))}
      {write.error && <p role="alert" className="error small">{write.error.message}</p>}
      {notice && !(target && editor?.edited) && <p className="small sec" role="status">{notice}</p>}
    </fieldset>
  );
}

export function SavedMixesOnly({ leveragedSymbols }: { leveragedSymbols?: string[] }) {
  const library = useSavedMixes();
  return <SavedMixes library={library} leveragedSymbols={leveragedSymbols} />;
}
