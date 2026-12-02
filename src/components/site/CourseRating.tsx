import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Star } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { getOwnCourseRating, saveCourseRating } from "@/lib/course-rating.functions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CourseRating({ courseId }: { courseId: string }) {
  const { user } = useAuth();
  const [selected, setSelected] = useState<number | null>(null);
  const queryClient = useQueryClient();
  const getRating = useServerFn(getOwnCourseRating);
  const saveRating = useServerFn(saveCourseRating);
  const queryKey = ["course-rating", courseId, user?.id];
  const { data, error, isPending } = useQuery({ queryKey, enabled: !!user, queryFn: () => getRating({ data: { courseId } }) });
  const mutation = useMutation({
    mutationFn: (rating: number) => saveRating({ data: { courseId, rating } }),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey, { rating: saved.rating, canRate: true });
      void queryClient.invalidateQueries({ queryKey: ["public", "stats"] });
    },
  });
  if (!user) return null;
  if (isPending) return <Loader2 aria-label="Loading your rating" className="mt-6 h-5 w-5 animate-spin text-muted-foreground" />;
  if (error) return <p role="alert" className="mt-6 text-sm text-destructive">Your rating couldn’t be loaded.</p>;
  if (!data?.canRate) return null;
  const value = selected ?? data.rating;
  return (
    <div className="mt-8 border-t border-border pt-6">
      <h3 className="text-lg font-semibold">Your course rating</h3>
      <div role="radiogroup" aria-label="Course rating" className="mt-3 flex flex-wrap gap-1">
        {[1, 2, 3, 4, 5].map((rating) => <Button key={rating} type="button" role="radio" aria-checked={value === rating} aria-label={`${rating} ${rating === 1 ? "star" : "stars"}`} title={`${rating} stars`} variant="ghost" size="icon" disabled={mutation.isPending} onClick={() => { setSelected(rating); mutation.reset(); }}><Star className={cn("h-6 w-6", value !== null && rating <= value ? "fill-gold text-gold" : "text-muted-foreground")} /></Button>)}
      </div>
      <Button type="button" variant="emerald" className="mt-3" disabled={value === null || mutation.isPending} onClick={() => { if (value !== null) mutation.mutate(value); }}>{mutation.isPending ? <Loader2 className="animate-spin" /> : <Star />} {data.rating === null ? "Save rating" : "Update rating"}</Button>
      {mutation.isSuccess && <p role="status" className="mt-2 text-sm text-success">Your rating is saved.</p>}
      {mutation.error && <p role="alert" className="mt-2 text-sm text-destructive">{mutation.error.message}</p>}
    </div>
  );
}