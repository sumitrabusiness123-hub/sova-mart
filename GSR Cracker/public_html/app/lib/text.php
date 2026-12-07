<?php
declare(strict_types=1);

/**
 * Turn admin-entered plain text into safe HTML.
 *   blank line  → new paragraph
 *   "## Title"  → heading
 *   "- item"    → bullet list
 *   **bold**    → bold
 * Everything is escaped first, so admins cannot inject scripts.
 */
function render_text(string $text, string $headingTag = 'h2'): string
{
    $text = str_replace("\r\n", "\n", trim($text));
    if ($text === '') {
        return '';
    }
    $html = '';
    foreach (preg_split('/\n{2,}/', $text) ?: [] as $block) {
        $blockLines = explode("\n", $block);
        $isList = count(array_filter($blockLines, fn($l) => preg_match('/^\s*[-*]\s+/', $l))) === count($blockLines);
        if ($isList) {
            $html .= '<ul>';
            foreach ($blockLines as $l) {
                $html .= '<li>' . inline_text(preg_replace('/^\s*[-*]\s+/', '', $l) ?? '') . '</li>';
            }
            $html .= '</ul>';
            continue;
        }
        if (preg_match('/^##\s+(.+)$/', $blockLines[0], $m)) {
            $html .= "<{$headingTag}>" . inline_text($m[1]) . "</{$headingTag}>";
            array_shift($blockLines);
            if (!$blockLines) {
                continue;
            }
        }
        $html .= '<p>' . implode('<br>', array_map('inline_text', $blockLines)) . '</p>';
    }
    return $html;
}

function inline_text(string $s): string
{
    $s = e($s);
    return preg_replace('/\*\*(.+?)\*\*/', '<strong>$1</strong>', $s) ?? $s;
}

/** Plain-text version for meta descriptions. */
function plain_text(string $text): string
{
    $text = preg_replace('/^##\s+/m', '', $text) ?? $text;
    $text = preg_replace('/^\s*[-*]\s+/m', '', $text) ?? $text;
    return trim(str_replace('**', '', $text));
}
