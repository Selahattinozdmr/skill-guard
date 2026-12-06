# Demo: malicious skill gets an F with evidence.
# Record with: vhs demo/demo.tape
# Requires VHS (https://github.com/charmbracelet/vhs). If it is not installed,
# the README shows the same terminal output as a static code block.

Output demo/demo.gif

Set Shell "zsh"
Set FontSize 18
Set Width 1200
Set Height 800
Set Padding 24
Set Margin 24
Set TypingSpeed 55ms
Set Theme "Catppuccin Mocha"

Hide
Type "clear"
Enter
Show

Type "node dist/cli.js corpus/malicious/curl-pipe"
Enter
Sleep 3s
Sleep 3s
