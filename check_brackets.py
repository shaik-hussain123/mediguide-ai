with open('server/routes/api.js') as f:
    lines = f.readlines()

start_line = 134  # export const apiRoutes = [
bracket_count = 0
paren_count = 0
brace_count = 0
in_string = False
escape = False
string_char = None

for i, line in enumerate(lines[start_line-1:], start=start_line):
    for char in line:
        if not in_string:
            if char in ('"', "'", "`"):
                in_string = True
                string_char = char
            elif char == '[':
                bracket_count += 1
            elif char == ']':
                bracket_count -= 1
                if bracket_count < 0:
                    print(f"ERROR: Unmatched ] at line {i}")
            elif char == '(':
                paren_count += 1
            elif char == ')':
                paren_count -= 1
                if paren_count < 0:
                    print(f"ERROR: Unmatched ) at line {i}")
            elif char == '{':
                brace_count += 1
            elif char == '}':
                brace_count -= 1
                if brace_count < 0:
                    print(f"ERROR: Unmatched }} at line {i}")
        else:
            if escape:
                escape = False
            elif char == '\\':
                escape = True
            elif char == string_char:
                in_string = False
                string_char = None

    if bracket_count == 0 and i > start_line:
        print(f"Array closed at line {i}")
        break

print(f"Final counts - brackets: {bracket_count}, parens: {paren_count}, braces: {brace_count}")