# What a teacher does to an exported pupils' copy in Word, done by Word itself:
#   powershell -File word.ps1 -dir <folder with fr.docx and ar.docx>
# writes fr-word.docx and ar-word.docx there. Saved as UTF-8 with its mark, for Windows PowerShell to read the accents.
param([Parameter(Mandatory)][string]$dir)
$edits = @{
  fr = @{ find = 'avec soin'; by = 'au crayon'; added = 'Une ligne de plus, écrite dans Word.'; cell = '9 × 4'; row = 'quinze'; sum = 'Somme : ' }
  ar = @{ find = 'بعناية'; by = 'بقلم الرصاص'; added = 'سطر أضيف في وورد.'; cell = '9 × 4'; row = 'خمسة عشر'; sum = 'المجموع: ' }
}
$word = New-Object -ComObject Word.Application
$word.Visible = $false; $word.DisplayAlerts = 0
# What Word corrects by itself while one types would change what the edit says.
$corrections = $word.Options.AutoFormatAsYouTypeReplaceQuotes; $word.Options.AutoFormatAsYouTypeReplaceQuotes = $false
try {
  foreach ($language in 'fr', 'ar') {
    $edit = $edits[$language]
    $doc = $word.Documents.Open("$dir\$language.docx", $false, $false)
    # A paragraph: some of its words replaced, new ones in colour.
    $range = $doc.Content
    if (-not $range.Find.Execute($edit.find)) { throw "$language : words not found" }
    $range.Text = $edit.by
    $range.Font.Color = 12611584
    $paragraph = $range.Paragraphs(1)
    # The equation's denominator and exponent.
    $math = $doc.OMaths(1)
    $fractions = @($math.Functions | Where-Object { $_.Type -eq 7 })
    $fractions[1].Frac.Den.Range.Text = '5'
    $power = @($math.Functions | Where-Object { $_.Type -eq 20 -or $_.Type -eq 19 })[-1]
    if ($power.Type -eq 19) { $power.ScrSup.Sup.Range.Text = '3' }
    # A table's joined cell, and a row added under it.
    $table = @($doc.Tables | Where-Object { $_.Rows.Count -eq 3 })[0]
    $table.Cell(3, 1).Range.Text = $edit.cell
    $table.Cell(3, 1).Select(); $word.Selection.InsertRowsBelow(1)
    $table.Cell(4, 1).Range.Text = $edit.row
    # A new line typed at the end of the instruction under the picture, then a sum the paper cannot draw.
    $after = $doc.Range($table.Range.End, $doc.Content.End)
    $target = @($after.Paragraphs | Where-Object { $_.Range.Text.Trim().Length -gt 5 })[0]
    $word.Selection.SetRange($target.Range.End - 1, $target.Range.End - 1)
    $word.Selection.TypeParagraph(); $word.Selection.TypeText($edit.added)
    $word.Selection.TypeParagraph(); $word.Selection.TypeText($edit.sum)
    $math = $doc.Range($word.Selection.Start, $word.Selection.Start)
    $math.Text = [string][char]0x2211 + '_(i=1)^n i'
    $null = $doc.OMaths.Add($math)
    $doc.OMaths($doc.OMaths.Count).BuildUp()
    # Two more answer lines, as Enter in them makes.
    $line = @($doc.Paragraphs | Where-Object { $_.Style.NameLocal -eq 'ExamPaperAnswerDotted' })[0]
    if ($line) { $word.Selection.SetRange($line.Range.Start, $line.Range.Start); $word.Selection.TypeParagraph(); $word.Selection.TypeParagraph() }
    # Neither who wrote it nor where.
    $doc.RemoveDocumentInformation(4); $doc.RemoveDocumentInformation(8)
    $doc.SaveAs([ref]"$dir\$language-word.docx", [ref]16)
    "$language : " + $doc.OMaths.Count + " equations; " + $math.Range.Text
    $doc.Close([ref]0)
  }
} finally { $word.Options.AutoFormatAsYouTypeReplaceQuotes = $corrections; $word.Quit() }
