"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { AdminLayout } from "@/components/layout/admin-layout";
import { PageHeader } from "@/components/layout/page-header";
import { useVendor } from "@/components/providers/vendor-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Edit2, GripVertical } from "lucide-react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface DeviceProfile {
  id: number;
  name: string;
  primaryColor?: string | null;
  createdAt: string;
  questions?: RatingQuestion[] | null;
}

interface RatingQuestion {
  id: number;
  deviceProfileId: number;
  questionText: string;
  questionType: "rating" | "multiple_choice" | "text" | "yes_no";
  order: number;
  required: boolean;
  options: string[] | { options: string[]; randomize?: boolean } | null;
  createdAt: string;
  updatedAt: string;
}

// Helper functions to normalize options structure
function getOptionsArray(options: string[] | { options: string[]; randomize?: boolean } | null): string[] {
  if (!options) return [];
  if (Array.isArray(options)) return options;
  return options.options || [];
}

function getRandomizeFlag(options: string[] | { options: string[]; randomize?: boolean } | null): boolean {
  if (!options || Array.isArray(options)) return false;
  return options.randomize || false;
}

function setOptionsArray(
  options: string[] | { options: string[]; randomize?: boolean } | null,
  newOptions: string[]
): string[] | { options: string[]; randomize?: boolean } {
  const randomize = getRandomizeFlag(options);
  if (randomize) {
    return { options: newOptions, randomize: true };
  }
  return newOptions;
}

function setRandomizeFlag(
  options: string[] | { options: string[]; randomize?: boolean } | null,
  randomize: boolean
): string[] | { options: string[]; randomize?: boolean } {
  const optionsArray = getOptionsArray(options);
  if (randomize) {
    return { options: optionsArray, randomize: true };
  }
  return optionsArray;
}

// Sortable Option Item Component for Multiple Choice Options
function SortableOptionItem({
  option,
  index,
  options,
  setOptions,
  onDelete,
  idPrefix = "option",
}: {
  option: string;
  index: number;
  options: string[];
  setOptions: (options: string[]) => void;
  onDelete: () => void;
  idPrefix?: string;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `${idPrefix}-${index}` });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex gap-2 items-center ${isDragging ? "ring-2 ring-primary rounded" : ""}`}
    >
      <div
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground transition-colors p-1 flex items-center"
        style={{ touchAction: "none" }}
        role="button"
        aria-label="Drag to reorder option"
        tabIndex={0}
      >
        <GripVertical className="h-4 w-4" />
      </div>
      <Input
        value={option}
        onChange={(e) => {
          const newOptions = [...options];
          newOptions[index] = e.target.value;
          setOptions(newOptions);
        }}
        placeholder={`Option ${index + 1}`}
        className="flex-1"
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onDelete}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

// Sortable Question Item Component
function SortableQuestionItem({
  question,
  index,
  editingQuestionId,
  questions,
  setQuestions,
  setEditingQuestionId,
  handleUpdateQuestion,
  handleDeleteQuestion,
  managingQuestionsFor,
  fetchQuestions,
}: {
  question: RatingQuestion;
  index: number;
  editingQuestionId: number | null;
  questions: RatingQuestion[];
  setQuestions: (questions: RatingQuestion[]) => void;
  setEditingQuestionId: (id: number | null) => void;
  handleUpdateQuestion: (id: number, updates: Partial<RatingQuestion>) => Promise<void>;
  handleDeleteQuestion: (id: number) => Promise<void>;
  managingQuestionsFor: number | null;
  fetchQuestions: (id: number) => Promise<void>;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: question.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <Card
      ref={setNodeRef}
      style={style}
      className={`p-4 ${isDragging ? "ring-2 ring-primary" : ""}`}
    >
      {editingQuestionId === question.id ? (
        <div className="space-y-3">
          <div className="space-y-2">
            <Label>Question Text</Label>
            <Input
              value={question.questionText}
              onChange={(e) => {
                const updated = questions.map(q => q.id === question.id ? { ...q, questionText: e.target.value } : q);
                setQuestions(updated);
              }}
            />
          </div>
          <div className="space-y-2">
            <Label>Question Type</Label>
            <Select
              value={question.questionType}
              onValueChange={(value: any) => {
                const updated = questions.map(q => q.id === question.id ? {
                  ...q,
                  questionType: value,
                  options: value === "multiple_choice" ? (getOptionsArray(q.options).length > 0 ? setOptionsArray(q.options, getOptionsArray(q.options)) : [""]) : q.options
                } : q);
                setQuestions(updated);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rating">Rating</SelectItem>
                <SelectItem value="multiple_choice">Multiple Choice</SelectItem>
                <SelectItem value="text">Text</SelectItem>
                <SelectItem value="yes_no">Yes/No</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`order-${question.id}`}>Order</Label>
            <Input
              id={`order-${question.id}`}
              type="number"
              min="0"
              value={question.order}
              onChange={(e) => {
                const updated = questions.map(q => q.id === question.id ? { ...q, order: parseInt(e.target.value) || 0 } : q);
                setQuestions(updated);
              }}
            />
            <p className="text-xs text-muted-foreground">
              Lower numbers appear first. You can also drag questions to reorder them.
            </p>
          </div>
          {question.questionType === "multiple_choice" && (() => {
            const optionsArray = getOptionsArray(question.options);
            const randomize = getRandomizeFlag(question.options);

            const handleOptionDragEnd = (event: DragEndEvent) => {
              const { active, over } = event;
              if (over && active.id !== over.id) {
                const activeId = String(active.id);
                const overId = String(over.id);
                const activeIndex = parseInt(activeId.replace(/^option-/, ""));
                const overIndex = parseInt(overId.replace(/^option-/, ""));
                if (!isNaN(activeIndex) && !isNaN(overIndex)) {
                  const newOptions = arrayMove(optionsArray, activeIndex, overIndex);
                  const updatedOptions = setOptionsArray(question.options, newOptions);
                  const updated = questions.map(q => q.id === question.id ? { ...q, options: updatedOptions } : q);
                  setQuestions(updated);
                }
              }
            };

            return (
              <div className="space-y-2">
                <Label>Options</Label>
                <DndContext
                  sensors={optionSensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleOptionDragEnd}
                >
                  <SortableContext
                    items={optionsArray.map((_, idx) => `option-${idx}`)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-2">
                      {optionsArray.map((opt, idx) => (
                        <SortableOptionItem
                          key={`option-${idx}`}
                          option={opt}
                          index={idx}
                          options={optionsArray}
                          setOptions={(newOptions) => {
                            const updatedOptions = setOptionsArray(question.options, newOptions);
                            const updated = questions.map(q => q.id === question.id ? { ...q, options: updatedOptions } : q);
                            setQuestions(updated);
                          }}
                          onDelete={() => {
                            const newOptions = optionsArray.filter((_, i) => i !== idx);
                            const updatedOptions = setOptionsArray(question.options, newOptions);
                            const updated = questions.map(q => q.id === question.id ? { ...q, options: updatedOptions } : q);
                            setQuestions(updated);
                          }}
                          idPrefix="option"
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const newOptions = [...optionsArray, ""];
                    const updatedOptions = setOptionsArray(question.options, newOptions);
                    const updated = questions.map(q => q.id === question.id ? { ...q, options: updatedOptions } : q);
                    setQuestions(updated);
                  }}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Option
                </Button>
                <div className="flex items-center space-x-2 pt-2">
                  <input
                    type="checkbox"
                    id={`randomize-${question.id}`}
                    checked={randomize}
                    onChange={(e) => {
                      const updatedOptions = setRandomizeFlag(question.options, e.target.checked);
                      const updated = questions.map(q => q.id === question.id ? { ...q, options: updatedOptions } : q);
                      setQuestions(updated);
                    }}
                    className="rounded"
                  />
                  <Label htmlFor={`randomize-${question.id}`}>Randomize option order</Label>
                </div>
                <p className="text-xs text-muted-foreground">
                  Drag options to reorder them. When randomize is enabled, options will be shown in random order to each user.
                </p>
              </div>
            );
          })()}
          <div className="flex items-center space-x-2">
            <input
              type="checkbox"
              checked={question.required}
              onChange={(e) => {
                const updated = questions.map(q => q.id === question.id ? { ...q, required: e.target.checked } : q);
                setQuestions(updated);
              }}
              className="rounded"
            />
            <Label>Required</Label>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => {
                const q = questions.find(q => q.id === question.id);
                if (q) {
                  handleUpdateQuestion(question.id, {
                    questionText: q.questionText,
                    questionType: q.questionType,
                    required: q.required,
                    options: q.options,
                    order: q.order,
                  });
                }
              }}
            >
              Save
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEditingQuestionId(null);
                fetchQuestions(managingQuestionsFor!);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 flex-1">
            <button
              {...attributes}
              {...listeners}
              className="mt-1 cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground transition-colors"
              aria-label="Drag to reorder"
            >
              <GripVertical className="h-5 w-5" />
            </button>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <Badge variant="secondary">{index + 1}</Badge>
                <Badge variant="outline">{question.questionType}</Badge>
                {question.required && <Badge variant="destructive">Required</Badge>}
              </div>
              <p className="font-medium">{question.questionText}</p>
              {question.questionType === "multiple_choice" && getOptionsArray(question.options).length > 0 && (
                <div className="mt-2">
                  <ul className="text-sm text-muted-foreground list-disc list-inside">
                    {getOptionsArray(question.options).map((opt, idx) => (
                      <li key={idx}>{opt}</li>
                    ))}
                  </ul>
                  {getRandomizeFlag(question.options) && (
                    <p className="text-xs text-muted-foreground mt-1 italic">
                      Options will be randomized
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditingQuestionId(question.id)}
            >
              <Edit2 className="h-4 w-4" />
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleDeleteQuestion(question.id)}
              className="text-destructive"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export default function DeviceProfilesPage() {
  const { data: session } = useSession();
  const { selectedVendor } = useVendor();
  const [profiles, setProfiles] = useState<DeviceProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editData, setEditData] = useState({
    name: "",
    primaryColor: "",
  });
  const [newData, setNewData] = useState({
    name: "",
    primaryColor: "",
  });
  const [error, setError] = useState("");
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [creating, setCreating] = useState(false);
  const [managingQuestionsFor, setManagingQuestionsFor] = useState<number | null>(null);
  const [questions, setQuestions] = useState<RatingQuestion[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null);
  const [newQuestion, setNewQuestion] = useState({
    questionText: "",
    questionType: "rating" as "rating" | "multiple_choice" | "text" | "yes_no",
    required: true,
    options: [] as string[],
    order: 0,
    randomizeOptions: false,
  });
  const [questionError, setQuestionError] = useState("");
  const lastFetchedVendorRef = useRef<number | null>(null);

  // Drag and drop sensors for questions
  const questionSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Drag and drop sensors for options (with different activation constraint)
  const optionSensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 3,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const fetchProfiles = useCallback(async () => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      setProfiles([]);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const res = await fetch("/api/device-profiles");
      const data = await res.json();
      setProfiles(data);
    } catch (error) {
      console.error("Failed to fetch device profiles:", error);
      setProfiles([]);
    } finally {
      setLoading(false);
    }
  }, [session?.user?.selectedVendorId]);

  // Clear data immediately when client-side vendor changes (for UX)
  useEffect(() => {
    if (selectedVendor?.id) {
      const sessionVendorId = session?.user?.selectedVendorId
        ? parseInt(session.user.selectedVendorId)
        : null;

      // If client vendor doesn't match session vendor yet, we're in transition
      if (sessionVendorId !== selectedVendor.id) {
        setProfiles([]);
        setLoading(true);
      }
    }
  }, [selectedVendor?.id, session?.user?.selectedVendorId]);

  // Fetch data when session's selectedVendorId changes (after sync is complete)
  useEffect(() => {
    const sessionVendorId = session?.user?.selectedVendorId
      ? parseInt(session.user.selectedVendorId)
      : null;

    if (!sessionVendorId) {
      // No vendor in session, clear everything
      lastFetchedVendorRef.current = null;
      setProfiles([]);
      setLoading(false);
      return;
    }

    // Only fetch if the session vendor changed
    if (sessionVendorId !== lastFetchedVendorRef.current) {
      lastFetchedVendorRef.current = sessionVendorId;
      fetchProfiles();
    }
  }, [session?.user?.selectedVendorId, fetchProfiles]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError("");

    try {
      const res = await fetch("/api/device-profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newData.name,
          primaryColor: newData.primaryColor || null,
        }),
      });

      if (!res.ok) {
        let errorMessage = "Failed to create device profile";
        try {
          const contentType = res.headers.get("content-type");
          if (contentType && contentType.includes("application/json")) {
            const data = await res.json();
            errorMessage = data.error || errorMessage;
          } else {
            const text = await res.text();
            errorMessage = text || errorMessage;
          }
        } catch (parseError) {
          errorMessage = res.statusText || errorMessage;
        }
        throw new Error(errorMessage);
      }

      setNewData({
        name: "",
        primaryColor: "",
      });
      setShowAddDialog(false);
      fetchProfiles();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    } finally {
      setCreating(false);
    }
  };

  const handleUpdate = async (id: number) => {
    setError("");

    try {
      const res = await fetch("/api/device-profiles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          name: editData.name,
          primaryColor: editData.primaryColor || null,
        }),
      });

      if (!res.ok) {
        let errorMessage = "Failed to update device profile";
        try {
          const contentType = res.headers.get("content-type");
          if (contentType && contentType.includes("application/json")) {
            const data = await res.json();
            errorMessage = data.error || errorMessage;
          } else {
            const text = await res.text();
            errorMessage = text || errorMessage;
          }
        } catch (parseError) {
          errorMessage = res.statusText || errorMessage;
        }
        throw new Error(errorMessage);
      }

      setEditingId(null);
      setEditData({ name: "", primaryColor: "" });
      fetchProfiles();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this device profile?")) {
      return;
    }

    setError("");

    try {
      const res = await fetch(`/api/device-profiles?id=${id}`, {
        method: "DELETE",
      });

      if (!res.ok) {
        let errorMessage = "Failed to delete device profile";
        try {
          const contentType = res.headers.get("content-type");
          if (contentType && contentType.includes("application/json")) {
            const data = await res.json();
            errorMessage = data.error || errorMessage;
          } else {
            const text = await res.text();
            errorMessage = text || errorMessage;
          }
        } catch (parseError) {
          errorMessage = res.statusText || errorMessage;
        }
        throw new Error(errorMessage);
      }

      fetchProfiles();
    } catch (err: any) {
      setError(err.message || "An unexpected error occurred");
    }
  };

  const startEdit = (profile: DeviceProfile) => {
    setEditingId(profile.id);
    setEditData({
      name: profile.name,
      primaryColor: profile.primaryColor || "",
    });
    setError("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditData({
      name: "",
      primaryColor: "",
    });
    setError("");
  };

  const fetchQuestions = async (profileId: number) => {
    try {
      setLoadingQuestions(true);
      const res = await fetch(`/api/rating-questions?deviceProfileId=${profileId}`);
      if (!res.ok) throw new Error("Failed to fetch questions");
      const data = await res.json();
      setQuestions(data.sort((a: RatingQuestion, b: RatingQuestion) => a.order - b.order));
    } catch (err: any) {
      setQuestionError(err.message || "Failed to load questions");
    } finally {
      setLoadingQuestions(false);
    }
  };

  const openQuestionsDialog = (profileId: number) => {
    setManagingQuestionsFor(profileId);
    setQuestionError("");
    setEditingQuestionId(null);
    setNewQuestion({
      questionText: "",
      questionType: "rating",
      required: true,
      options: [],
      order: questions.length,
      randomizeOptions: false,
    });
    fetchQuestions(profileId);
  };

  const handleAddQuestion = async () => {
    if (!managingQuestionsFor) return;
    if (!newQuestion.questionText.trim()) {
      setQuestionError("Question text is required");
      return;
    }
    if (newQuestion.questionType === "multiple_choice" && newQuestion.options.length === 0) {
      setQuestionError("Multiple choice questions require at least one option");
      return;
    }

    setQuestionError("");
    try {
      // Prepare options for multiple choice questions
      let optionsToSend: any = null;
      if (newQuestion.questionType === "multiple_choice") {
        if (newQuestion.randomizeOptions) {
          optionsToSend = { options: newQuestion.options, randomize: true };
        } else {
          optionsToSend = newQuestion.options;
        }
      }

      const res = await fetch("/api/rating-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceProfileId: managingQuestionsFor,
          questionText: newQuestion.questionText,
          questionType: newQuestion.questionType,
          order: newQuestion.order,
          required: newQuestion.required,
          options: optionsToSend,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create question");
      }
      setNewQuestion({
        questionText: "",
        questionType: "rating",
        required: true,
        options: [],
        order: questions.length,
        randomizeOptions: false,
      });
      await fetchQuestions(managingQuestionsFor);
    } catch (err: any) {
      setQuestionError(err.message || "Failed to add question");
    }
  };

  const handleUpdateQuestion = async (questionId: number, updates: Partial<RatingQuestion>) => {
    if (!managingQuestionsFor) return;
    setQuestionError("");
    try {
      const res = await fetch(`/api/rating-questions/${questionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update question");
      }
      setEditingQuestionId(null);
      await fetchQuestions(managingQuestionsFor);
    } catch (err: any) {
      setQuestionError(err.message || "Failed to update question");
    }
  };

  const handleDeleteQuestion = async (questionId: number) => {
    if (!confirm("Are you sure you want to delete this question?")) return;
    setQuestionError("");
    try {
      const res = await fetch(`/api/rating-questions/${questionId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to delete question");
      }
      await fetchQuestions(managingQuestionsFor!);
    } catch (err: any) {
      setQuestionError(err.message || "Failed to delete question");
    }
  };

  const handleReorderQuestions = async (newOrder: RatingQuestion[]) => {
    if (!managingQuestionsFor) return;
    setQuestionError("");
    try {
      // Update order for all questions
      await Promise.all(
        newOrder.map((q, index) =>
          handleUpdateQuestion(q.id, { order: index })
        )
      );
      await fetchQuestions(managingQuestionsFor);
    } catch (err: any) {
      setQuestionError(err.message || "Failed to reorder questions");
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = questions.findIndex((q) => q.id === active.id);
      const newIndex = questions.findIndex((q) => q.id === over.id);

      const newOrder = arrayMove(questions, oldIndex, newIndex);
      setQuestions(newOrder);
      handleReorderQuestions(newOrder);
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Device Profiles"
        backHref="/admin/analytics"
        backLabel="Back to Dashboard"
        action={
          <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
            <DialogTrigger asChild>
              <Button
                onClick={() => {
                  setShowAddDialog(true);
                  setError("");
                  setNewData({
                    name: "",
                    primaryColor: "",
                  });
                }}
              >
                Add Profile
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add New Device Profile</DialogTitle>
                <DialogDescription>
                  Create a device profile and add custom questions for the kiosk experience.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleAdd} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="newProfileName">Profile Name</Label>
                  <Input
                    id="newProfileName"
                    type="text"
                    value={newData.name}
                    onChange={(e) => setNewData({ ...newData, name: e.target.value })}
                    maxLength={120}
                    required
                    autoFocus
                    placeholder="e.g., Standard Profile"
                  />
                  <p className="text-xs text-muted-foreground">
                    After creating the profile, you can add questions using the "Manage Questions" button.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newProfileColor">Primary Color (Optional)</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="newProfileColor"
                      type="color"
                      value={newData.primaryColor || "#6D31F7"}
                      onChange={(e) => setNewData({ ...newData, primaryColor: e.target.value })}
                      className="w-16 h-10 cursor-pointer"
                    />
                    <Input
                      type="text"
                      value={newData.primaryColor || ""}
                      onChange={(e) => setNewData({ ...newData, primaryColor: e.target.value })}
                      placeholder="#6D31F7"
                      pattern="^#[0-9A-Fa-f]{6}$"
                      className="flex-1"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    This color will be used as the primary color in the kiosk screen.
                  </p>
                </div>
                {error && (
                  <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
                    {error}
                  </div>
                )}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                  onClick={() => {
                    setShowAddDialog(false);
                    setNewData({
                      name: "",
                    });
                    setError("");
                  }}
                >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={creating}>
                    {creating ? "Creating..." : "Create Profile"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />
      <div className="px-6 py-6">
        {error && !showAddDialog && (
          <div className="mb-4 bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
            {error}
          </div>
        )}
        <Card className="border border-border">
          <CardHeader className="border-b border-border">
            <CardTitle>All Device Profiles</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-2 p-6">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border">
                    <TableHead>Name</TableHead>
                    <TableHead>Questions</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {profiles.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={3}
                        className="text-center text-muted-foreground py-8"
                      >
                        No device profiles found
                      </TableCell>
                    </TableRow>
                  ) : (
                    profiles.map((profile) => (
                      <TableRow key={profile.id} className="border-b border-border hover:bg-muted/50">
                        <TableCell className="font-medium">
                          {editingId === profile.id ? (
                            <div className="space-y-2">
                              <Input
                                type="text"
                                value={editData.name}
                                onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                                maxLength={120}
                                autoFocus
                                className="max-w-xs"
                                placeholder="Profile name"
                              />
                              <div className="flex items-center gap-2">
                                <Input
                                  type="color"
                                  value={editData.primaryColor || "#6D31F7"}
                                  onChange={(e) => setEditData({ ...editData, primaryColor: e.target.value })}
                                  className="w-16 h-8 cursor-pointer"
                                />
                                <Input
                                  type="text"
                                  value={editData.primaryColor || ""}
                                  onChange={(e) => setEditData({ ...editData, primaryColor: e.target.value })}
                                  placeholder="#6D31F7"
                                  className="max-w-xs"
                                  pattern="^#[0-9A-Fa-f]{6}$"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <span>{profile.name}</span>
                              {profile.primaryColor && (
                                <div
                                  className="w-4 h-4 rounded border border-border"
                                  style={{ backgroundColor: profile.primaryColor }}
                                  title={`Primary color: ${profile.primaryColor}`}
                                />
                              )}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openQuestionsDialog(profile.id)}
                              className="border-border"
                            >
                              Manage Questions
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          {editingId === profile.id ? (
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="default"
                                onClick={() => handleUpdate(profile.id)}
                              >
                                Save
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={cancelEdit}
                                className="border-border"
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => startEdit(profile)}
                                className="border-border"
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleDelete(profile.id)}
                                className="border-border text-destructive hover:text-destructive hover:bg-destructive/10"
                              >
                                Delete
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Questions Management Dialog */}
      <Dialog open={managingQuestionsFor !== null} onOpenChange={(open) => !open && setManagingQuestionsFor(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Manage Questions</DialogTitle>
            <DialogDescription>
              Add, edit, and reorder questions for this device profile.
            </DialogDescription>
          </DialogHeader>
          {questionError && (
            <div className="bg-destructive/10 border border-destructive text-destructive px-4 py-3 rounded-md text-sm">
              {questionError}
            </div>
          )}
          <div className="space-y-4">
            {/* Add New Question Form */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Add New Question</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Question Text</Label>
                  <Input
                    value={newQuestion.questionText}
                    onChange={(e) => setNewQuestion({ ...newQuestion, questionText: e.target.value })}
                    placeholder="Enter question text..."
                  />
                </div>
                <div className="space-y-2">
                  <Label>Question Type</Label>
                  <Select
                    value={newQuestion.questionType}
                    onValueChange={(value: any) => setNewQuestion({
                      ...newQuestion,
                      questionType: value,
                      options: value === "multiple_choice" ? [""] : [],
                      randomizeOptions: false,
                    })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="rating">Rating (1-5)</SelectItem>
                      <SelectItem value="multiple_choice">Multiple Choice</SelectItem>
                      <SelectItem value="text">Text Input</SelectItem>
                      <SelectItem value="yes_no">Yes/No</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="order">Order</Label>
                  <Input
                    id="order"
                    type="number"
                    min="0"
                    value={newQuestion.order}
                    onChange={(e) => setNewQuestion({ ...newQuestion, order: parseInt(e.target.value) || 0 })}
                    placeholder="Order (0, 1, 2...)"
                  />
                  <p className="text-xs text-muted-foreground">
                    Lower numbers appear first. You can also drag questions to reorder them.
                  </p>
                </div>
                {newQuestion.questionType === "multiple_choice" && (() => {
                  const handleNewOptionDragEnd = (event: DragEndEvent) => {
                    const { active, over } = event;
                    if (over && active.id !== over.id) {
                      const activeId = String(active.id);
                      const overId = String(over.id);
                      const activeIndex = parseInt(activeId.replace(/^option-new-/, ""));
                      const overIndex = parseInt(overId.replace(/^option-new-/, ""));
                      if (!isNaN(activeIndex) && !isNaN(overIndex)) {
                        const newOptions = arrayMove(newQuestion.options, activeIndex, overIndex);
                        setNewQuestion({ ...newQuestion, options: newOptions });
                      }
                    }
                  };

                  return (
                    <div className="space-y-2">
                      <Label>Options</Label>
                      <DndContext
                        sensors={optionSensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleNewOptionDragEnd}
                      >
                        <SortableContext
                          items={newQuestion.options.map((_, idx) => `option-new-${idx}`)}
                          strategy={verticalListSortingStrategy}
                        >
                          <div className="space-y-2">
                            {newQuestion.options.map((option, idx) => (
                              <SortableOptionItem
                                key={`option-new-${idx}`}
                                option={option}
                                index={idx}
                                options={newQuestion.options}
                                setOptions={(newOptions) => setNewQuestion({ ...newQuestion, options: newOptions })}
                                onDelete={() => {
                                  const newOptions = newQuestion.options.filter((_, i) => i !== idx);
                                  setNewQuestion({ ...newQuestion, options: newOptions });
                                }}
                                idPrefix="option-new"
                              />
                            ))}
                          </div>
                        </SortableContext>
                      </DndContext>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setNewQuestion({ ...newQuestion, options: [...newQuestion.options, ""] })}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        Add Option
                      </Button>
                      <div className="flex items-center space-x-2 pt-2">
                        <input
                          type="checkbox"
                          id="randomizeOptions"
                          checked={newQuestion.randomizeOptions}
                          onChange={(e) => setNewQuestion({ ...newQuestion, randomizeOptions: e.target.checked })}
                          className="rounded"
                        />
                        <Label htmlFor="randomizeOptions">Randomize option order</Label>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Drag options to reorder them. When randomize is enabled, options will be shown in random order to each user.
                      </p>
                    </div>
                  );
                })()}
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="required"
                    checked={newQuestion.required}
                    onChange={(e) => setNewQuestion({ ...newQuestion, required: e.target.checked })}
                    className="rounded"
                  />
                  <Label htmlFor="required">Required</Label>
                </div>
                <Button onClick={handleAddQuestion} type="button">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Question
                </Button>
              </CardContent>
            </Card>

            {/* Questions List */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Questions ({questions.length})</CardTitle>
              </CardHeader>
              <CardContent>
                {loadingQuestions ? (
                  <div className="space-y-2">
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </div>
                ) : questions.length === 0 ? (
                  <p className="text-muted-foreground text-center py-4">No questions yet. Add one above.</p>
                ) : (
                  <DndContext
                    sensors={questionSensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={questions.map((q) => q.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="space-y-2">
                        {questions.map((question, index) => (
                          <SortableQuestionItem
                            key={question.id}
                            question={question}
                            index={index}
                            editingQuestionId={editingQuestionId}
                            questions={questions}
                            setQuestions={setQuestions}
                            setEditingQuestionId={setEditingQuestionId}
                            handleUpdateQuestion={handleUpdateQuestion}
                            handleDeleteQuestion={handleDeleteQuestion}
                            managingQuestionsFor={managingQuestionsFor}
                            fetchQuestions={fetchQuestions}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                )}
              </CardContent>
            </Card>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManagingQuestionsFor(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
