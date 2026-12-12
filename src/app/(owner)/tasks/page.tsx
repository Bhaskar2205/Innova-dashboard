import { getDb } from "@/lib/db";
import { requirePage, seesMoney } from "@/lib/viewer";
import { hideAmounts, num } from "@/lib/format";
import { TASK_STATUSES, type Task } from "@/lib/types";
import { Card, Empty, PageHeader, SourceBadge, StatTile, StatusPill, Tabs, DownloadLink } from "@/components/ui";
import { ActionButton, CopyButton, FormDialog, UploadForm } from "@/components/client";
import { Field, Grid, SelectField, TextArea } from "@/components/fields";
import { deleteTask, importCallResults, saveTask, setTaskStatus } from "@/app/actions";

const AGENT_PROMPT = `आप [आपका नाम] की AI असिस्टेंट हैं। आप {naam} को उनके काम का अपडेट लेने के लिए कॉल कर रही हैं।

काम: {kaam}
आख़िरी तारीख: {deadline}
पिछला अपडेट: {pichla_update}

कॉल ऐसे करें:
1. बताएँ कि आप [आपका नाम] की AI असिस्टेंट हैं और {kaam} का अपडेट लेने के लिए कॉल किया है।
2. पूछें कि काम कहाँ तक पहुँचा।
3. अगर काम पूरा नहीं हुआ है, तो पूछें कि कब तक होगा और कोई दिक्कत तो नहीं है।
4. उनका जवाब छोटे में दोहराकर पक्का करें।
5. धन्यवाद बोलकर कॉल खत्म करें।

नियम:
- हिंदी में, छोटे वाक्यों में और विनम्रता से बात करें। सामने वाला अंग्रेज़ी मिलाकर बोले, तो आप भी वैसे ही बोलें।
- कॉल 2–3 मिनट से लंबी न करें।
- पैसे, नए वादे या किसी फ़ैसले की बात खुद न करें। ऐसा कुछ पूछा जाए तो कहें कि आप [आपका नाम] को बता देंगी।
- अगर व्यक्ति व्यस्त है, तो पूछें कि दोबारा कब कॉल करें।`;

const WELCOME = "नमस्ते {naam} जी, मैं [आपका नाम] की AI असिस्टेंट बोल रही हूँ। क्या अभी दो मिनट बात हो सकती है?";

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const sp = await searchParams;
  const filter = typeof sp.show === "string" ? sp.show : "open";
  const prefill = sp.new === "1";
  const pre = {
    name: typeof sp.name === "string" ? sp.name : "",
    phone: typeof sp.phone === "string" ? sp.phone : "",
    task: typeof sp.task === "string" ? sp.task : "",
  };

  const money = seesMoney(await requirePage("tasks"));
  const db = await getDb();
  const tasks = db.tasks.filter((t) => (filter === "open" ? t.status !== "Done" : filter === "done" ? t.status === "Done" : true));
  const pending = db.tasks.filter((t) => t.status === "Pending");

  return (
    <>
      <PageHeader
        eyebrow="Manage"
        title="Follow-up calls"
        badge={<SourceBadge kind={db.meta.sample.tasks ? "sample" : "yours"} />}
        subtitle="Who to call about which job. Download the list for your Bolna AI calling agent, then upload Bolna's report to bring everyone's answers back here."
        actions={
          <>
            {money && (
              <DownloadLink href="/export/bolna">
                Download for Bolna ({pending.length})
              </DownloadLink>
            )}
            <FormDialog
              trigger="+ New call"
              triggerClassName="btn btn-primary"
              title="New follow-up call"
              action={saveTask}
              defaultOpen={prefill}
            >
              <TaskFields task={prefill ? ({ ...pre, deadline: "", lastUpdate: "", status: "Pending" } as Partial<Task>) : undefined} />
            </FormDialog>
          </>
        }
      />

      <div className="grid grid-cols-3 gap-3">
        <StatTile label="To call" value={num(pending.length)} note="status Pending" />
        <StatTile label="Called, awaiting work" value={num(db.tasks.filter((t) => t.status === "Called").length)} />
        <StatTile label="Done" value={num(db.tasks.filter((t) => t.status === "Done").length)} />
      </div>

      <div className="mt-5">
        <Tabs
          items={[
            { href: "/tasks", label: "Open", active: filter === "open" },
            { href: "/tasks?show=done", label: "Done", active: filter === "done" },
            { href: "/tasks?show=all", label: "All", active: filter === "all" },
          ]}
        />
      </div>

      <Card pad={false}>
        {tasks.length === 0 ? (
          <div className="p-5">
            <Empty>No calls here.</Empty>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Task (kaam)</th>
                  <th>Deadline</th>
                  <th>Last update</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap">
                      <div className="font-medium">{t.name}</div>
                      {money ? (
                        <a className="text-xs text-ink-3 hover:underline" href={`tel:${t.phone}`}>
                          {t.phone}
                        </a>
                      ) : (
                        <div className="text-xs text-ink-3">{hidePhone(t.phone)}</div>
                      )}
                    </td>
                    <td className="max-w-[300px]">{money ? t.task : hideAmounts(t.task)}</td>
                    <td className="whitespace-nowrap">{t.deadline}</td>
                    <td className="max-w-[300px] text-ink-2">{money ? t.lastUpdate : hideAmounts(t.lastUpdate)}</td>
                    <td>
                      <StatusPill tone={t.status === "Done" ? "good" : t.status === "Called" ? "neutral" : "warning"}>{t.status}</StatusPill>
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {t.status !== "Done" && (
                          <ActionButton action={setTaskStatus.bind(null, t.id, "Done")} title="Mark done">
                            Done
                          </ActionButton>
                        )}
                        {t.status === "Done" && (
                          <ActionButton action={setTaskStatus.bind(null, t.id, "Pending")} title="Call again">
                            Reopen
                          </ActionButton>
                        )}
                        <FormDialog trigger="Edit" triggerClassName="btn btn-sm" title={`Edit call: ${t.name}`} action={saveTask}>
                          <TaskFields task={money ? t : { ...t, task: hideAmounts(t.task), lastUpdate: hideAmounts(t.lastUpdate) }} showPhone={money} />
                        </FormDialog>
                        {money && (
                          <ActionButton action={deleteTask.bind(null, t.id)} confirmText={`Delete the call to ${t.name}?`} className="btn btn-sm btn-ghost btn-danger">
                            Delete
                          </ActionButton>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title="Bring answers back from Bolna" subtitle="Bolna → Reports → download the batch CSV, then upload it here">
          <UploadForm
            action={importCallResults}
            label="Upload report"
            hint="Matches each row to a call by phone number and copies the summary into “Last update”; the call is marked Called."
          />
        </Card>
        <Card title="How to run the calls" subtitle="Set up once on bolna.ai (from the chat on 3 Dec)">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm text-ink-2">
            <li>Create a Bolna account and a new agent; set the language to Hindi.</li>
            <li>Paste the prompt and welcome message below. Replace [आपका नाम] with your name.</li>
            <li>Click “Download for Bolna” and upload that file under Deploy → Batches. Run now or schedule.</li>
            <li>Calls go from a Bolna number. Showing your own mobile needs a separate SIP setup.</li>
            <li>First run a test with your own number in the list. Tell people beforehand that an AI will call.</li>
          </ol>
        </Card>
      </div>

      <Card
        className="mt-5"
        title="Agent prompt (Hindi)"
        actions={
          <>
            <CopyButton text={AGENT_PROMPT} label="Copy prompt" />
            <CopyButton text={WELCOME} label="Copy welcome message" />
          </>
        }
      >
        <pre className="whitespace-pre-wrap rounded-lg bg-surface-2 p-4 text-[13px] leading-relaxed">{AGENT_PROMPT}</pre>
        <p className="mt-3 text-sm">
          <span className="text-ink-2">Welcome message:</span> {WELCOME}
        </p>
      </Card>
    </>
  );
}

/** "+919883433238" -> "•••••• 3238", for staff, who don't see phone numbers. */
const hidePhone = (p: string) => (p ? `•••••• ${p.slice(-4)}` : "");

/** showPhone: false when staff edit a call; they don't see the number and the server keeps it. A new call still needs one. */
function TaskFields({ task, showPhone = true }: { task?: Partial<Task>; showPhone?: boolean }) {
  return (
    <Grid>
      {task?.id && <input type="hidden" name="id" value={task.id} />}
      <Field label="Name (naam)" name="name" defaultValue={task?.name} required />
      {showPhone || !task?.id ? (
        <Field label="Mobile number" name="phone" defaultValue={task?.phone} required placeholder="98xxxxxxxx or +9198xxxxxxxx" />
      ) : (
        <div className="field">
          Mobile number
          <div className="input bg-surface-2 text-ink-3">{hidePhone(task.phone ?? "")}</div>
        </div>
      )}
      <TextArea label="Task to ask about (kaam)" name="task" defaultValue={task?.task} rows={2} />
      <Field label="Deadline" name="deadline" defaultValue={task?.deadline} placeholder="e.g. 12 December" />
      <SelectField label="Status" name="status" defaultValue={task?.status ?? "Pending"} options={[...TASK_STATUSES]} />
      <TextArea label="Last update (pichla update)" name="lastUpdate" defaultValue={task?.lastUpdate} rows={2} />
    </Grid>
  );
}
