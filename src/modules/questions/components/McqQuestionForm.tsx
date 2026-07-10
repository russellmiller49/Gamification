"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useFieldArray } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  RadioGroup,
  RadioGroupItem,
} from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createMcqQuestionAction,
  updateMcqQuestionAction,
} from "@/modules/questions/actions";

export interface BuilderQuestion {
  id: string;
  stem: string;
  explanation: string | null;
  difficulty: number;
  points: number;
  options: { id: string; text: string }[];
  correctOptionId: string;
}

const DIFFICULTY_LABELS: Record<number, string> = {
  1: "1 — Intro",
  2: "2 — Easy",
  3: "3 — Medium",
  4: "4 — Hard",
  5: "5 — Expert",
};

// Client-side mirror of the server schema (which re-validates everything).
const formSchema = z
  .object({
    stem: z.string().trim().min(1, "Question text is required").max(2000),
    explanation: z.string().trim().max(2000),
    difficulty: z.number().int().min(1).max(5),
    points: z.number().int().min(1, "Points must be at least 1").max(1000),
    options: z
      .array(
        z.object({
          id: z.string().optional(),
          text: z.string().trim().min(1, "Option text is required").max(500),
        }),
      )
      .min(2)
      .max(8),
    correctIndex: z.number().int().min(0, "Choose the correct answer"),
  })
  .refine((data) => data.correctIndex < data.options.length, {
    message: "Choose which option is correct",
    path: ["correctIndex"],
  });

type FormValues = z.infer<typeof formSchema>;

interface McqQuestionFormProps {
  gameId: string;
  question?: BuilderQuestion;
  onSaved: () => void;
}

export function McqQuestionForm({
  gameId,
  question,
  onSaved,
}: McqQuestionFormProps) {
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: question
      ? {
          stem: question.stem,
          explanation: question.explanation ?? "",
          difficulty: question.difficulty,
          points: question.points,
          options: question.options.map((option) => ({ ...option })),
          correctIndex: Math.max(
            0,
            question.options.findIndex(
              (option) => option.id === question.correctOptionId,
            ),
          ),
        }
      : {
          stem: "",
          explanation: "",
          difficulty: 2,
          points: 10,
          options: [{ text: "" }, { text: "" }, { text: "" }, { text: "" }],
          correctIndex: 0,
        },
  });

  const optionsArray = useFieldArray({
    control: form.control,
    name: "options",
  });

  async function onSubmit(values: FormValues) {
    const result = question
      ? await updateMcqQuestionAction({
          ...values,
          gameId,
          questionId: question.id,
        })
      : await createMcqQuestionAction({ ...values, gameId });

    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(question ? "Question updated" : "Question added");
    onSaved();
  }

  const correctIndex = form.watch("correctIndex");

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        <FormField
          control={form.control}
          name="stem"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Question</FormLabel>
              <FormControl>
                <Textarea
                  rows={3}
                  placeholder="e.g. Which structure separates the right upper and middle lobes?"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">
            Options{" "}
            <span className="font-normal text-muted-foreground">
              (select the correct answer)
            </span>
          </legend>
          <RadioGroup
            value={String(correctIndex)}
            onValueChange={(value) =>
              form.setValue("correctIndex", Number(value), {
                shouldValidate: true,
              })
            }
            className="space-y-2"
          >
            {optionsArray.fields.map((fieldItem, index) => (
              <div key={fieldItem.id} className="flex items-center gap-2">
                <RadioGroupItem
                  value={String(index)}
                  id={`option-correct-${index}`}
                  aria-label={`Mark option ${index + 1} as correct`}
                />
                <FormField
                  control={form.control}
                  name={`options.${index}.text`}
                  render={({ field }) => (
                    <FormItem className="flex-1 gap-1">
                      <FormControl>
                        <Input
                          placeholder={`Option ${index + 1}`}
                          aria-label={`Option ${index + 1} text`}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={optionsArray.fields.length <= 2}
                  onClick={() => {
                    optionsArray.remove(index);
                    if (correctIndex >= index && correctIndex > 0) {
                      form.setValue("correctIndex", correctIndex - 1);
                    }
                  }}
                >
                  Remove
                </Button>
              </div>
            ))}
          </RadioGroup>
          {form.formState.errors.correctIndex ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {form.formState.errors.correctIndex.message}
            </p>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={optionsArray.fields.length >= 8}
            onClick={() => optionsArray.append({ text: "" })}
          >
            Add option
          </Button>
        </fieldset>

        <FormField
          control={form.control}
          name="explanation"
          render={({ field }) => (
            <FormItem>
              <FormLabel>
                Explanation{" "}
                <span className="font-normal text-muted-foreground">
                  (shown after answering)
                </span>
              </FormLabel>
              <FormControl>
                <Textarea rows={2} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="difficulty"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Difficulty</FormLabel>
                <Select
                  value={String(field.value)}
                  onValueChange={(value) => field.onChange(Number(value))}
                >
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {[1, 2, 3, 4, 5].map((level) => (
                      <SelectItem key={level} value={String(level)}>
                        {DIFFICULTY_LABELS[level]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="points"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Points</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    min={1}
                    max={1000}
                    value={field.value}
                    onChange={(event) =>
                      field.onChange(event.target.valueAsNumber)
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="flex justify-end gap-2">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting
              ? "Saving…"
              : question
                ? "Save question"
                : "Add question"}
          </Button>
        </div>
      </form>
    </Form>
  );
}

export { DIFFICULTY_LABELS };
