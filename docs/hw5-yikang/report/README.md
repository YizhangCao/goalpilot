# Render commands (report)

Requires Quarto and a LaTeX distribution with XeLaTeX and KOMA-Script.

```bash
quarto render Retrospective.qmd --to pdf
quarto render Retrospective.qmd --to docx
quarto render Retrospective.qmd --to html
quarto render Retrospective.qmd --to pdf -M keep-tex:true   # also keeps the .tex source
```
