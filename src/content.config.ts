import { defineCollection } from "astro:content"
import { file } from "astro/loaders"
import { z } from "astro/zod"

const projects = defineCollection({
  loader: file("src/content/projects/projects.json"),
  schema: z.object({
    order: z.number(),
    title: z.string(),
    image_alt: z.string(),
    githubURL: z.url(),
    deployedURL: z.url(),
    deployedLabel: z.string(),
    caseStudyURL: z.url().optional(),
    caseStudyLabel: z.string().optional(),
    description: z.string(),
  }),
})

const skills = defineCollection({
  loader: file("src/content/skills/skills.json"),
  schema: z.object({
    order: z.number(),
    title: z.string().trim().min(1),
    technologies: z.array(z.string().trim().min(1)).min(1),
  }),
})

export const collections = { projects, skills }
