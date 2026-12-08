"use client";
// Teams of one event: add many at once (names, members, generated logins), edit, reset a
// password, delete. Passwords are stored hashed, so new ones are shown once to copy or download.
import { useState, type FormEvent } from "react";
import { Check, Copy, DiceFive, DownloadSimple, PencilSimple, Plus, Trash } from "@phosphor-icons/react";
import { Sheet } from "@/components/Sheet";
import { Button, EmptyState, Field, Input, Spinner, TeamSwatch } from "@/components/ui";
import { api } from "@/lib/client";
import type { EventTeam } from "@/lib/events";
import { TEAM_COLORS } from "@/lib/types";
import type { EventTabProps } from "./context";
import { downloadCsv, errorText, fileSafe, IconButton, Section, Textarea, useApiData } from "./shared";

type Credential = { name: string; username: string; password: string };

const WORDS = ["byte", "pixel", "stack", "cloud", "kernel", "octo", "commit", "merge", "lambda", "token", "vector", "socket"];
function randomPassword() {
  const pick = () => WORDS[Math.floor(Math.random() * WORDS.length)];
  return `${pick()}-${pick()}-${Math.floor(10 + Math.random() * 90)}`;
}

/** "Team | member, member" per line. Members are optional. */
function parseTeams(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, ...rest] = line.split(/\s*[|\t]\s*/);
      return { name, members: rest.join(",").split(",").map((m) => m.trim()).filter(Boolean) };
    });
}

export function TeamsTab({ event, version, toast, confirm }: EventTabProps) {
  const { data, reload } = useApiData<{ teams: EventTeam[] }>(`/api/admin/events/${event.id}/teams`, toast, version);
  const [sheet, setSheet] = useState<"add" | EventTeam | null>(null);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const teams = data?.teams;

  const remove = async (t: EventTeam) => {
    const ok = await confirm({
      title: `Delete ${t.name}?`,
      body: "Their buzzes and points in this event are removed too. This can't be undone.",
      actions: [{ id: "delete", label: "Delete team", variant: "danger" }],
    });
    if (!ok) return;
    try {
      await api(`/api/admin/teams/${t.id}`, undefined, "DELETE");
      reload();
    } catch (err) {
      toast(errorText(err, "Couldn't delete."));
    }
  };

  const showCredentials = (list: Credential[]) => {
    setSheet(null);
    setCredentials(list);
    reload();
  };

  return (
    <Section
      title="Teams"
      description="Teams belong to this event only. Sign-in usernames are unique within the event, so next year's event can reuse them."
      action={<Button onClick={() => setSheet("add")}><Plus size={18} weight="bold" /> Add teams</Button>}
    >
      {credentials.length ? <CredentialsPanel eventName={event.name} list={credentials} onDismiss={() => setCredentials([])} /> : null}

      {!teams ? (
        <div className="grid place-items-center py-16"><Spinner /></div>
      ) : !teams.length ? (
        <EmptyState
          title="No teams yet"
          body="Paste the registered team names, one per line. Logins are generated for you."
          action={<Button onClick={() => setSheet("add")}>Add teams</Button>}
        />
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {teams.map((t) => (
            <li key={t.id} className="panel flex items-center gap-3 py-3 pl-4 pr-2">
              <TeamSwatch color={t.color} size={14} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate font-medium">
                  {t.name}
                  {t.firstSeen ? <span title="Has signed in" className="text-accent"><Check size={14} weight="bold" /></span> : null}
                </p>
                <p className="truncate text-sm text-muted">
                  <span className="font-mono">{t.username}</span>
                  {t.members.length ? ` · ${t.members.join(", ")}` : ""}
                </p>
              </div>
              <IconButton onClick={() => setSheet(t)} aria-label={`Edit ${t.name}`}><PencilSimple size={18} /></IconButton>
              <IconButton
                tone="danger" disabled={event.status === "live" || (event.status === "open" && teams.length === 1)}
                onClick={() => remove(t)} aria-label={`Delete ${t.name}`}
              ><Trash size={18} /></IconButton>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet === "add" ? "Add teams" : "Edit team"}>
        {sheet === "add" ? <AddTeamsForm eventId={event.id} onCreated={showCredentials} /> : null}
        {sheet && sheet !== "add" ? (
          <EditTeamForm key={sheet.id} team={sheet} onSaved={(credential) => showCredentials(credential ? [credential] : [])} />
        ) : null}
      </Sheet>
    </Section>
  );
}

function CredentialsPanel({ eventName, list, onDismiss }: { eventName: string; list: Credential[]; onDismiss: () => void }) {
  const text = list.map((c) => `${c.name}\nUsername: ${c.username}\nPassword: ${c.password}`).join("\n\n");
  return (
    <div className="grid gap-3 rounded-2xl bg-accent-soft p-4 shadow-[inset_0_0_0_1px_rgb(63_185_80/0.3)]">
      <p className="text-sm">
        <strong>Copy these logins now.</strong> Passwords are stored hashed, so they can&apos;t be shown again. You can always set a new one.
      </p>
      <div className="max-h-56 overflow-auto rounded-xl bg-bg/60">
        <table className="w-full text-left text-sm">
          <tbody className="divide-y divide-white/5">
            {list.map((c) => (
              <tr key={c.username}>
                <td className="px-3 py-2 font-medium">{c.name}</td>
                <td className="px-3 py-2 font-mono text-muted">{c.username}</td>
                <td className="px-3 py-2 font-mono text-accent">{c.password}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard?.writeText(text)}><Copy size={16} /> Copy</Button>
        <Button
          size="sm" variant="secondary"
          onClick={() => downloadCsv(`${fileSafe(eventName)}_logins.csv`, [["Team", "Username", "Password"], ...list.map((c) => [c.name, c.username, c.password])])}
        >
          <DownloadSimple size={16} /> Download CSV
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>Done</Button>
      </div>
    </div>
  );
}

function AddTeamsForm({ eventId, onCreated }: { eventId: string; onCreated: (c: Credential[]) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = parseTeams(text);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!parsed.length) return;
    setBusy(true);
    setError("");
    try {
      const { created } = await api<{ created: Credential[] }>(`/api/admin/events/${eventId}/teams`, { teams: parsed });
      onCreated(created);
    } catch (err) {
      setError(errorText(err, "Couldn't add the teams."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="One team per line" hint="Add members after a | separated by commas. Pasting two columns from a spreadsheet works too.">
        <Textarea
          value={text} onChange={(e) => setText(e.target.value)} autoFocus rows={8} spellCheck={false}
          placeholder={"Null Pointers | Asha, Ravi\nStack Smashers | Meera, Karthik, Sai\nThe Debuggers"}
        />
      </Field>
      <p className="text-sm text-muted">Usernames come from the team name and passwords are generated. You can edit either afterwards.</p>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Button type="submit" size="lg" busy={busy} disabled={!parsed.length}>
        {parsed.length > 1 ? `Add ${parsed.length} teams` : "Add team"}
      </Button>
    </form>
  );
}

function EditTeamForm({ team, onSaved }: { team: EventTeam; onSaved: (credential?: Credential) => void }) {
  const [name, setName] = useState(team.name);
  const [username, setUsername] = useState(team.username);
  const [password, setPassword] = useState("");
  const [members, setMembers] = useState(team.members.join(", "));
  const [color, setColor] = useState(team.color);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const memberList = members.split(",").map((m) => m.trim()).filter(Boolean);
      const savedName = name.trim();
      const savedUsername = username.trim().toLowerCase();
      await api(`/api/admin/teams/${team.id}`, {
        name: savedName, color, members: memberList,
        ...(savedUsername === team.username ? {} : { username: savedUsername }),
        ...(password ? { password } : {}),
      }, "PATCH");
      onSaved(password ? { name: savedName, username: savedUsername, password } : undefined);
    } catch (err) {
      setError(errorText(err, "Couldn't save."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Team name">
        <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
      </Field>
      <Field label="Members" hint="Separated by commas.">
        <Input value={members} onChange={(e) => setMembers(e.target.value)} placeholder="Asha, Ravi" />
      </Field>
      <Field label="Username" hint="Lowercase letters, numbers, dot, dash or underscore.">
        <Input value={username} onChange={(e) => setUsername(e.target.value)} required autoCapitalize="none" spellCheck={false} className="font-mono" />
      </Field>
      <Field label="New password" hint="Leave empty to keep the current one. Changing it signs the team out on every device.">
        <div className="flex gap-2">
          <Input value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" autoComplete="off" />
          <Button type="button" variant="secondary" onClick={() => setPassword(randomPassword())} aria-label="Generate a password"><DiceFive size={18} /></Button>
        </div>
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Color</legend>
        <div className="flex flex-wrap gap-2">
          {TEAM_COLORS.map((c) => (
            <button
              key={c} type="button" onClick={() => setColor(c)} aria-label={c} aria-pressed={color === c}
              className={`size-10 rounded-xl transition-[scale,box-shadow] duration-150 active:scale-[0.96] ${color === c ? "shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-fg)]" : ""}`}
              style={{ background: c }}
            />
          ))}
        </div>
      </fieldset>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <Button type="submit" size="lg" busy={busy}>Save changes</Button>
    </form>
  );
}
