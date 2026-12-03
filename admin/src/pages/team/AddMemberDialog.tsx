import { createEffect, createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import { api } from "~/api/client";
import type { Role, TeamMemberInput } from "~/api/types";
import { createAction } from "~/lib/action";
import { t } from "~/i18n";
import { Button } from "~/components/ui/Button";
import { Modal } from "~/components/ui/Dialog";
import { Input } from "~/components/ui/Input";
import { Select } from "~/components/ui/Select";

export const ROLES: Role[] = ["owner", "manager", "sales"];

const blank = (): TeamMemberInput => ({ name: "", username: "", password: "", role: "sales" });

export function AddMemberDialog(props: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const [draft, setDraft] = createStore<TeamMemberInput>(blank());
  const [submitted, setSubmitted] = createSignal(false);

  createEffect(() => {
    if (props.open) {
      setDraft(blank());
      setSubmitted(false);
    }
  });

  const errors = () => ({
    name: !draft.name.trim() && t("common.required"),
    username: !draft.username.trim() && t("common.required"),
    password: draft.password.length < 8 && t("team.passwordHint"),
  });

  const add = createAction(() => api.team.add({ ...draft, name: draft.name.trim(), username: draft.username.trim() }), {
    success: () => t("team.added"),
    onSuccess: () => {
      props.onAdded();
      props.onClose();
    },
  });

  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (Object.values(errors()).every((x) => !x)) void add.run();
  };
  const show = (e: string | false) => (submitted() ? e : false);

  return (
    <Modal
      open={props.open}
      onOpenChange={(o) => !o && props.onClose()}
      title={t("team.add")}
      description={t("team.roleHelp")}
      footer={
        <>
          <Button onClick={props.onClose}>{t("common.cancel")}</Button>
          <Button type="submit" form="member-form" variant="primary" loading={add.pending()}>
            {t("common.add")}
          </Button>
        </>
      }
    >
      <form id="member-form" class="space-y-4" onSubmit={submit} novalidate>
        <Input label={t("common.name")} required value={draft.name} onInput={(e) => setDraft("name", e.currentTarget.value)} error={show(errors().name)} />
        <Input label={t("team.username")} required dir="ltr" autocomplete="off" value={draft.username} onInput={(e) => setDraft("username", e.currentTarget.value)} error={show(errors().username)} />
        <Input
          label={t("team.password")}
          required
          type="password"
          dir="ltr"
          autocomplete="new-password"
          hint={t("team.passwordHint")}
          value={draft.password}
          onInput={(e) => setDraft("password", e.currentTarget.value)}
          error={show(errors().password)}
        />
        <Select label={t("team.role")} value={draft.role} onChange={(v) => setDraft("role", v as Role)} options={ROLES.map((r) => ({ value: r, label: t(`role.${r}`) }))} />
      </form>
    </Modal>
  );
}
