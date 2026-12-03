import { Link } from "@tanstack/react-router";
import { Clock, PlayCircle } from "lucide-react";
import type { PublicCourse } from "@/lib/public.functions";
import { FREE_LESSON_LIMIT, formatCoursePrice, isCourseFree } from "@/lib/access";
import { formatCourseDuration } from "@/lib/syllabus";
import { CourseThumbnail } from "@/components/site/CourseThumbnail";
import { Reveal } from "@/components/site/MotionPrimitives";

export function CourseCard({ course, index = 0 }: { course: PublicCourse; index?: number }) {
  const freeCourse = course.is_free === true || isCourseFree(course.price_etb);
  return (
    <Reveal index={index} className="flex h-full">
      <Link
        to="/courses/$slug"
        params={{ slug: course.slug }}
        className="cosmic-card lift group relative flex w-full flex-col overflow-hidden rounded-[22px]"
      >
        <div className="h-1 w-full bg-neon-gradient opacity-80 transition-opacity duration-300 group-hover:opacity-100" />
        <div className="relative aspect-[16/10] overflow-hidden">
          <CourseThumbnail
            imageUrl={course.image_url}
            course={course}
            alt={course.title}
            className="h-full w-full transition-transform duration-700 ease-out group-hover:scale-105"
          />
          <div className="bg-fade-deep absolute inset-0 opacity-75 transition-opacity duration-300 group-hover:opacity-65" />
          <div className="absolute inset-x-4 bottom-3 flex items-center justify-between gap-2 text-[13px] font-extrabold uppercase tracking-[0.12em]">
            <span className="text-[#27d7f0] drop-shadow">
              {course.category?.name ?? "Course"}
            </span>
            <span className={freeCourse ? "text-[#2ee59d]" : "text-gold"}>
              {freeCourse
                ? "Free course"
                : `${FREE_LESSON_LIMIT} free ${FREE_LESSON_LIMIT === 1 ? "preview" : "previews"}`}
            </span>
          </div>
        </div>

        <div className="flex flex-1 flex-col p-6">
          <h3 className="text-[22px] font-black leading-snug text-foreground transition-colors group-hover:text-gold">
            {course.title}
          </h3>
          <p className="mt-2.5 line-clamp-2 text-base leading-relaxed text-[#aab2d8]">
            {course.short_description}
          </p>

          <div className="mt-auto flex items-center justify-between border-t border-white/10 pt-4 text-[15px]">
            <div className="flex items-center gap-3.5 text-[#aab2d8] tabular-nums">
              <span className="flex items-center gap-1.5 transition-transform duration-300 group-hover:translate-x-0.5">
                <PlayCircle className="h-4 w-4 text-[#3b9dff]" />
                {course.lesson_count}
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-[#27d7f0]" />
                {formatCourseDuration(course.total_minutes, course.duration_hours)}
              </span>
            </div>
            <span
              className={
                freeCourse
                  ? "font-display text-lg font-black text-[#2ee59d]"
                  : "font-display text-xl font-black text-gold"
              }
            >
              {freeCourse ? "Free (ETB 0)" : formatCoursePrice(course.price_etb)}
            </span>
          </div>
        </div>
      </Link>
    </Reveal>
  );
}
