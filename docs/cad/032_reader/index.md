# CAD032: CVX Reader

## Overview

Convex presents users with a rich variety of decentralised data structures.

There is a common requirement for such data structures to be presented in text format. The Reader is a software component that can read CVM Values from a standard `.CVX` file format.

This CAD defines the text format: the forms that a Reader accepts, and the CVM Value that each one produces.

## Format

CVX text is a sequence of **forms**. Each form produces one CVM Value. Letters and digits in the syntax below are ASCII; other Unicode characters may appear in Strings, Characters and comments.

### Basic literals

Most basic values are available as literals in the reader.

```clojure
;; Integers - can be big integers
1
-15
456576575675675676586787888

;; Doubles
1.0
-1e89
##Inf               ; Positive Infinity
##-Inf              ; Negative Infinity
##NaN               ; Not-a-number

;; Strings
"Hello World"
"My name is \"Shady\""

;; Characters
\a
\newline

;; Booleans
true
false

;; Nil value
nil

;; Addresses
#13

;; Blobs
0x1234abcd
```

| Literal | Syntax |
|---|---|
| Integer | An optional `-`, then one or more decimal digits |
| Double | An optional `-` and one or more decimal digits, followed by a fraction, an exponent, or a fraction then an exponent. A fraction is `.` and one or more digits. An exponent is `e` or `E`, an optional `-`, and one or more digits. Also `##Inf`, `##-Inf` and `##NaN` |
| Boolean | `true` or `false` |
| Nil | `nil` |
| Address | `#`, then one or more decimal digits |
| Blob | `0x`, then two hexadecimal digits for each byte, in either case. `0x` alone is the empty Blob |

A number ends at whitespace, a bracket, a comment or the end of the text. Any other character directly after it is an error, as in `12a` or `-1ab`.

There is no `+` sign for numbers, and a Double needs a digit before its `.`: `+1` and `.5` are Symbols.

#### Strings

A String is enclosed in double quotes, and may contain line breaks. A `"` or `\` inside it MUST be escaped. The escapes are:

| Escape | Character |
|---|---|
| `\b` | Backspace |
| `\t` | Tab |
| `\n` | Line feed |
| `\f` | Form feed |
| `\r` | Carriage return |
| `\"` | Double quote |
| `\'` | Single quote |
| `\\` | Backslash |
| `\0` to `\377` | The character with that octal code, written with one to three octal digits. Three digits are allowed only when the first is `0` to `3` |
| `\uXXXX` | The UTF-16 code unit with that value, written with four hexadecimal digits. A character outside the Basic Multilingual Plane is written as a surrogate pair, e.g. `\uD83D\uDE00` |

A `\` followed by anything else is an error.

#### Characters

A Character is a `\` followed by one of:

- any single character, e.g. `\a` or `\(`
- `u` and four hexadecimal digits, e.g. `\u0041`
- one of the names `newline`, `return`, `space`, `tab`, `formfeed` or `backspace`

The longest match applies, so `\newline` is one Character rather than `\n` followed by other text.

### Data structures

```clojure
;; Vectors
[1 2 3]

;; Lists
(+ 2 3 4)

;; Sets
#{:foo :bar}

;; Maps
{:a 1, :b 2}

;; Index (note: uses tagged reader syntax)
#Index {0x1234 :foo}
```

Each contains zero or more forms, and MUST be closed by the bracket that matches its opening one. A Map alternates keys and values, so it MUST contain an even number of forms.

### Symbols

Symbols consist of alphanumeric characters plus any of: `.*+!-_?$%&=<>:#`

Examples:

```
foo
this-is-a-descriptive-name
mysym1456757
*hello*
+++<>+++
```

Symbols cannot start with a number (including a `-` followed by a digit), `:` or `#`, since these map to other readable types. These characters *are* valid elsewhere in the symbol.

There are three special cases:

- `/` on its own is a Symbol.
- `#%` followed by a symbolic name is a Symbol whose name includes the `#%`, e.g. `#%foo`.
- `nil`, `true` and `false` are literals, not Symbols.

Symbols MUST be 1-128 bytes in length, as [CAD002](../002_values/index.md) specifies. This restriction has several purposes:
- It ensures that symbols are *always* embedded values
- It discourages excessive name lengths: symbols are intended for human readability!
- Empty symbols would be problematic for many reasons

### Keywords

Keywords start with `:` and are followed by a symbolic name with the same rules as a Symbol.

Examples:

```
:foo
:name
:special-key
```

`:/` is also a Keyword. Any further `:` characters before the name are part of it, so `::foo` is the Keyword whose name is `:foo`.

### Whitespace

Whitespace is any combination of space, tab, comma, line feed and carriage return characters.

Line comments are also considered whitespace. A line comment is the semicolon `;` to the end of the line.

```clojure
;;;; This is a line comment

[some symbols]   ; This is also a comment that will be treated as whitespace
```

Whitespace MAY be omitted in cases where there is no ambiguity, e.g.:

```clojure
(+(+ 2 3)(+ 4 5))
```

#### Discarded forms

`#_` discards the form that follows it. It can be used wherever a sequence of forms is read, including inside a data structure. Several in a row discard the same number of forms.

```clojure
[1 #_ 2 3]
=> [1 3]

[#_ #_ 1 2 3]
=> [3]
```

### Quoting and lookup

These prefixes and paths are shorthand for Lists:

| Syntax | Produces |
|---|---|
| `'form` | `(quote form)` |
| `` `form `` | `(quasiquote form)` |
| `~form` | `(unquote form)` |
| `~@form` | `(unquote-splicing form)` |
| `@name` | `(resolve name)` |
| `foo/bar` | `(lookup foo bar)` |
| `#13/bar` | `(lookup #13 bar)` |

In a path, each `/` and the name after it directly follow the part before. A longer path nests from the left: `foo/bar/baz` produces `(lookup (lookup foo bar) baz)`.

### Syntax Objects

A syntax object is a value with attached metadata. Conceptually, syntax objects can be considered as wrapped values with a metadata map.

Syntax objects can be specified in the Reader with the `^` symbol preceding some metadata value and the value to wrap. The exact handling of the metadata depends on its type: 

```clojure
;; A Syntax object with the value [1 2 3] and the metadata {:foo bar}
^{:foo bar} [1 2 3]       

;; Special handling for Symbol - adds the metadata {:tag SomeSymbol}
^SomeSymbol 127

;; Special handling for Keyword - adds the metadata {:test true}
^:test (fn [] (test-name))
```

Note: The Convex Lisp compiler generally compiles syntax objects to an expression that returns the value, rather than the syntax object itself. So you may need to quote a syntax object if you wish to obtain one in CVM code:

```clojure
^:foo [1 2 3]
=> [1 2 3]

(quote ^:foo [1 2 3])
=> ^{:foo true} [1 2 3]

;; This also works, but may be confusing.
'^{:foo true} [1 2 3]
=> ^{:foo true} [1 2 3]
```

### Tagged values

The reader supports **tagged values** where custom tags indicate how a value should be interpreted. A tag is `#` followed by a letter, then any number of letters, digits and `.` characters. It applies to the form that follows it.

```clojure
;; You can tag with #Index to signify an Index rather than a regular map
#Index {0x :empty-blob}
=> #Index {0x :empty-blob}

;; A CVM Result record
#Result {:id 2,:result 2}

;; A signed value
#Signed {:public-key 0x8556aba53e4de38cc4e8775b546261c803eb0b09bd9d8868ebefd469f6e93e37,
         :signature 0xb85f149acac95790d2bccdd8c3bf32ac603e8a34a9378684ba073bb2065455d56056a5240283b4d1d39f1d04c69cf53acc5236710fa8d76ecfe2e8e9795f9502,
         :value {:origin #12,:sequence 5,:command 1}}
```

`Index`, `Result` and `Signed` are the tags defined at present. Tags allow the format to be extended in future, so a Reader ignores a tag that it does not recognise and reads the value after it as normal: `#foo 1` is read as `1`.

This is mostly useful for CVM types such as records which do not have a direct data structure representation. In the future, this may be extended to allow more custom types.

### Encoded values

Any CVM Value can be written as `#[`, the hexadecimal digits of its [CAD003](../003_encoding/index.md) encoding, and `]`, with no whitespace between them. For example, `#[1101]` is the Integer `1`.

## Usage

:::danger
If receiving symbols as strings from untrusted sources, ensure these are passed through the reader and result in a valid symbol rather than used directly. This is to avoid possible code injection attacks. The string `"filler-symbol (malicious-code)"` is an instructive example.
:::

## Conventions

### `.cvx` File Extensions

Files intended to be read by the reader conventionally utilise a `.cvx` extension. 

Applications SHOULD name readable files with the `.cvx` extension.


### Mime Types

The mime type used for Convex reader compatible files is `application/cvx`

Applications SHOULD return `application/cvx` as the `Content-Type` header in response to HTTP requests that return `.cvx` readable text files.

## Reference implementation

The reference implementation is the `convex.core.lang.Reader` class in the Convex `convex-core` module (Java):

```java
import convex.core.data.ACell;
import convex.core.data.AVector;
import convex.core.data.Symbol;
import convex.core.data.prim.AInteger;
import convex.core.lang.Reader;

public class ReaderExample {
    public static void main(String[] args) {
        // Each throws a ClassCastException if the value is not of the expected type
        AVector<ACell> vector = Reader.read("[1 2 3]");
        AInteger integer = Reader.read("546456456");
        Symbol symbol = Reader.read("foobar");
    }
}
```

- `Reader.read` reads text that contains exactly one form, and `Reader.readAll` reads every form in a text. Errors in the syntax give the line and column where the problem was found.
- `Reader.readOne` reads the next form from a stream and leaves the rest unread. A console or socket can use it to handle each form as soon as it is complete.
- The syntax is written as an [ANTLR grammar](https://github.com/Convex-Dev/convex/blob/develop/convex-core/src/main/antlr4/convex/core/lang/reader/antlr/Convex.g4), which can be a starting point for a parser in any language that ANTLR supports.

Some behaviour may not be expected from the format alone:

- If a Map repeats a key, the last value is used.
- Metadata that is not a Map or Keyword is treated in the same way as a Symbol, so `^"text" foo` has the metadata `{:tag "text"}`.
- `Reader.read` and `Reader.readAll` allow whitespace before the `/` in a path, so `foo /bar` is read as `(lookup foo bar)`. `Reader.readOne` ends the form at the whitespace.
- A negative number followed directly by two or more other characters, such as `-1ab`, is currently read as a Symbol rather than reported as an error.

## See also

- [CAD002: CVM Values](../002_values/index.md)
- [CAD003: Encoding](../003_encoding/index.md)
- [CAD026: Convex Lisp](../026_lisp/index.md)
