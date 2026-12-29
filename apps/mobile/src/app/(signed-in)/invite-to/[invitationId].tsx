import { schemas, toBubbleError } from "@bubble/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { useAccount } from "@/account/AccountProvider";
import { acceptTarget } from "@/account/invitations";
import { api } from "@/lib/supabase";
import { nameFont } from "@/looks/looks";
import { SoapBubble } from "@/looks/SoapBubble";
import { colors, radius } from "@/theme";
import { Button } from "@/ui/Button";

/** What you need to know about a bubble before joining it, and the two answers. */
export default function InviteTo() {
  const { invitationId } = useLocalSearchParams<{ invitationId: string }>();
  const router = useRouter();
  const { account, linkToken, refresh, dismissLink } = useAccount();
  // Kept as it was on opening, so the page doesn't empty while it closes.
  const [invitation] = useState(() =>
    account?.invitations.find((i) => i.id === invitationId),
  );
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  if (!invitation) {
    return (
      <View style={styles.body}>
        <Text style={styles.copy}>This invitation is no longer open.</Text>
      </View>
    );
  }

  async function answer(action: "accept" | "decline") {
    if (!invitation) return;
    setBusy(action);
    setProblem(null);
    try {
      if (action === "accept")
        await api.acceptInvite(acceptTarget(invitation, linkToken));
      else await api.declineInvite(invitation.id, reason);
      if (invitation.fromLink) await dismissLink();
      await refresh();
      if (action === "decline") return router.back();
      router.dismissTo("/");
      router.push({
        pathname: "/front/[id]",
        params: { id: invitation.bubble.id },
      });
    } catch (error) {
      const failure = toBubbleError(error);
      setProblem(failure.message);
      if (failure.code === "invitation_unavailable") await refresh();
      setBusy(null);
    }
  }

  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={styles.body}
      keyboardShouldPersistTaps="handled"
    >
      <SoapBubble bubble={invitation.bubble} size={120} />
      <Text
        accessibilityRole="header"
        style={[styles.name, nameFont(invitation.bubble.look.nameStyle, 32)]}
      >
        {invitation.bubbleName}
      </Text>
      {invitation.description ? (
        <Text style={styles.about}>{invitation.description}</Text>
      ) : null}
      <Text style={styles.copy}>
        {[
          invitation.invitedBy ? `Invited by ${invitation.invitedBy}` : null,
          invitation.members === 1
            ? "1 person"
            : `${invitation.members} people`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      <View style={styles.answers}>
        {declining ? (
          <>
            <TextInput
              accessibilityLabel="Reason for declining"
              editable={busy === null}
              maxLength={schemas.declineReasonMax}
              multiline
              onChangeText={setReason}
              placeholder="Reason (optional). Only the host sees it."
              placeholderTextColor={colors.quiet}
              style={styles.input}
              value={reason}
            />
            <Button
              label="Decline"
              variant="danger"
              busy={busy === "decline"}
              onPress={() => void answer("decline")}
            />
            <Button
              label="Back"
              variant="quiet"
              disabled={busy !== null}
              onPress={() => setDeclining(false)}
            />
          </>
        ) : (
          <>
            <Button
              label="Join"
              busy={busy === "accept"}
              onPress={() => void answer("accept")}
            />
            <Button
              label="No thanks"
              variant="quiet"
              disabled={busy !== null}
              onPress={() => setDeclining(true)}
            />
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { alignItems: "center", gap: 8, padding: 24, paddingTop: 36 },
  name: { color: colors.ink, marginTop: 8, textAlign: "center" },
  about: {
    color: colors.ink,
    fontSize: 17,
    lineHeight: 24,
    textAlign: "center",
  },
  copy: { color: colors.quiet, fontSize: 15, textAlign: "center" },
  answers: { alignSelf: "stretch", gap: 8, marginTop: 24 },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.control,
    color: colors.ink,
    fontSize: 16,
    minHeight: 72,
    padding: 12,
    textAlignVertical: "top",
  },
  error: { color: colors.danger, fontSize: 15, textAlign: "center" },
});
