import { createEffect, createSignal, Show } from "solid-js";
import { createStore } from "solid-js/store";
import { api } from "~/api/client";
import { EXPENSE_CATEGORIES, type Expense, type ExpenseCategory } from "~/api/types";
import { createAction } from "~/lib/action";
import { todayYmd } from "~/lib/format";
import { storeCurrency } from "~/lib/session";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Modal } from "~/components/ui/Dialog";
import { Input, Textarea } from "~/components/ui/Input";
import { MoneyInput } from "~/components/ui/MoneyInput";
import { Select } from "~/components/ui/Select";

interface Draft {
  name: string;
  category: ExpenseCategory;
  amount: number | null;
  spentOn: string;
  note: string;
}

const blank = (): Draft => ({ name: "", category: "other", amount: null, spentOn: todayYmd(), note: "" });

export function ExpenseForm(props: { open: boolean; expense: Expense | null; onClose: () => void; onSaved: () => void; onDelete: (e: Expense) => void }) {
  const [draft, setDraft] = createStore<Draft>(blank());
  const [submitted, setSubmitted] = createSignal(false);

  createEffect(() => {
    if (!props.open) return;
    setDraft(props.expense ? { ...props.expense } : blank());
    setSubmitted(false);
  });

  const errors = () => ({
    name: !draft.name.trim() && t("common.required"),
    amount: (draft.amount === null || draft.amount <= 0) && t("common.required"),
    spentOn: !draft.spentOn && t("common.required"),
  });

  const save = createAction(
    () => {
      const body = { name: draft.name.trim(), category: draft.category, amount: draft.amount!, spentOn: draft.spentOn, note: draft.note };
      return props.expense ? api.expenses.update(props.expense.id, body) : api.expenses.create(body);
    },
    {
      success: () => t("common.saved"),
      onSuccess: () => {
        props.onSaved();
        props.onClose();
      },
    },
  );

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (Object.values(errors()).every((x) => !x)) void save.run();
  };
  const show = (e: string | false) => (submitted() ? e : false);

  return (
    <Modal
      open={props.open}
      onOpenChange={(o) => !o && props.onClose()}
      title={props.expense ? t("expenses.edit") : t("expenses.new")}
      footer={
        <>
          <Show when={props.expense}>
            <Button variant="ghost" class="me-auto text-danger" onClick={() => props.onDelete(props.expense!)}>
              {t("common.delete")}
            </Button>
          </Show>
          <Button onClick={props.onClose}>{t("common.cancel")}</Button>
          <Button type="submit" form="expense-form" variant="primary" loading={save.pending()}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <form id="expense-form" class="space-y-4" onSubmit={submit} novalidate>
        <Input label={t("common.name")} required value={draft.name} onInput={(e) => setDraft("name", e.currentTarget.value)} error={show(errors().name)} />
        <div class="grid gap-4 sm:grid-cols-2">
          <Select
            label={t("expenses.category")}
            value={draft.category}
            onChange={(v) => setDraft("category", v as ExpenseCategory)}
            options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`expense.${c}`) }))}
          />
          <MoneyInput label={t("expenses.amount")} required currency={storeCurrency()} value={draft.amount} onChange={(v) => setDraft("amount", v)} error={show(errors().amount)} />
        </div>
        <Input label={t("expenses.spentOn")} type="date" required value={draft.spentOn} onChange={(e) => setDraft("spentOn", e.currentTarget.value)} error={show(errors().spentOn)} />
        <Textarea label={t("common.note")} value={draft.note} onInput={(e) => setDraft("note", e.currentTarget.value)} />
      </form>
    </Modal>
  );
}
