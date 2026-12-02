---
layout: project-article
title: Markdown article preview
permalink: /markdown-preview/
---
# Markdown article preview

These examples use a replica recovering from a dropped connection to show how the portfolio renders an engineering article.

## Inline formatting

The *first attempt* was **acknowledged** and the ~~second write~~ was discarded.
Use `afterSeq` for the cursor, <kbd>Enter</kbd> to submit, and <mark>inspect</mark> to highlight a result.
CPU cost grew from 2<sup>3</sup> units to 2<sup>4</sup>. The log labels water H<sub>2</sub>O.

[Section link](#links-and-media), [project by reference][project], <https://example.org/> and <review@example.org>.

A literal \*asterisk\* and an escaped pipe \| are plain text. First line\
second line.

## Queries and lists

1. Open the log.
   - Read the first event.
   - Read the second event.
2. Compare the results.

- [x] Read the local cursor.
- [ ] Fetch the suffix.

> The replica saw an unexpected gap.
>
> > The upstream log still held the missing events.

> [!NOTE]
> The same cursor may appear twice.

> [!TIP]
> Keep the request small.

> [!IMPORTANT]
> Check the current owner.

> [!WARNING]
> A retry can duplicate work.

> [!CAUTION]
> The offset refers to this stream.

---

Tables and code
---------------

| Stage | Count | Result |
| :---- | ----: | :----: |
| Read | 12 | *ready* |
| Apply | 3 | `done` |

```typescript
const event = { sequence: 42, name: "commit" };
console.log(event.sequence);
```

    An indented code block with a long token:
    replica_partition_northwest_2019_11_29_0000000000000000000000000000000000000000000000000000000000000000000000000000000000

```mermaid
flowchart LR
    accTitle: Replay data path
    accDescr: The log supplies committed events to the replica.
    Log --> Replica
```

## Links and media

![Cadeira's telephone and table illustration](../img/cadeiraai-banner.svg)

<details markdown="1">
<summary>Log excerpt</summary>

The first entry is **committed**.

</details>

## Formulae

The cost is $$n^2$$ operations in this example.

$$
T(n) = \frac{n(n+1)}{2}
$$

<math display="inline"><msup><mi>n</mi><mn>2</mn></msup></math>

```math
q = \sqrt{n}
```

A code span preserves delimiters such as `\(x\)`.

### Glossary and notes

A WAL records the commit.[^commit] The same note can be referenced again.[^commit]

WAL
: A write-ahead log.

*[WAL]: Write-ahead log

[^commit]: The server appended the record before replying.

#### Ordering

The first level of ordering uses the stream's own counter.

##### Scope

A stream owns its counter.

###### Boundary

Snapshots include a counter.

## Café 東京

A heading can contain a non-Latin name.

## Café 東京

Independent headings may have identical labels.

[project]: ../projects/cadeira/index.md
