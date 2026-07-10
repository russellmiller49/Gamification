"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createGameAction, updateGameAction } from "@/modules/games/actions";
import {
  createGameSchema,
  type CreateGameFormValues,
  type CreateGameInput,
} from "@/modules/games/schemas";
import { THEMES } from "@/modules/games/themes";

interface GameFormProps {
  mode: "create" | "edit";
  gameId?: string;
  defaultValues?: CreateGameFormValues;
}

export function GameForm({ mode, gameId, defaultValues }: GameFormProps) {
  const router = useRouter();
  const form = useForm<CreateGameFormValues, unknown, CreateGameInput>({
    resolver: zodResolver(createGameSchema),
    defaultValues: defaultValues ?? {
      title: "",
      subject: "",
      audience: "",
      description: "",
      themeKey: "classic",
    },
  });

  async function onSubmit(values: CreateGameInput) {
    const result =
      mode === "create"
        ? await createGameAction(values)
        : await updateGameAction({ ...values, gameId });

    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    if (mode === "create") {
      toast.success("Game created");
      router.push(`/games/${result.data.gameId}`);
    } else {
      toast.success("Game settings saved");
      router.refresh();
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Title</FormLabel>
              <FormControl>
                <Input placeholder="e.g. Airway Adventures" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="subject"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Subject</FormLabel>
                <FormControl>
                  <Input
                    placeholder="e.g. Pulmonary medicine"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="audience"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Audience</FormLabel>
                <FormControl>
                  <Input placeholder="e.g. First-year fellows" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Description</FormLabel>
              <FormControl>
                <Textarea
                  rows={3}
                  placeholder="What will learners practice in this game?"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="themeKey"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Theme</FormLabel>
              <Select onValueChange={field.onChange} value={field.value}>
                <FormControl>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choose a theme" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {Object.entries(THEMES).map(([key, theme]) => (
                    <SelectItem key={key} value={key}>
                      {theme.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormDescription>
                Controls how the game looks to learners. More customization
                arrives with the theme editor.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting
            ? "Saving…"
            : mode === "create"
              ? "Create game"
              : "Save settings"}
        </Button>
      </form>
    </Form>
  );
}
