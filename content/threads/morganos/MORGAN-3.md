---
title: "MORGAN: morganOS: 3. Let's print stuff."
heading: "MORGAN: morganOS: 3. Let's print stuff."
date: 2026-12-21
---

## Foreword

> Absolutely miserable day I am having today, but since I am already fucked might as well do something, like writing this blog.

So, welcome my nonexistent readers to the blog2 of morganOS journey in zig. A quick reminder to read previous blog if you wanna follow everything.


Now let us pray for her majesty blessing and start this blog.

<div class="wiki-img-center">
    <img src="https://files.catbox.moe/uaw0g0.jpg" height="300">
    <div class="caption"><b>Morgan</b> — The Fairy Queen blessing be with us.</div>
</div>

---

Well I started writing this blog on 3/12/26 and today is 21/12/26. Late late late, but well that is how it is.

## _start

So, first of all what is the layout of the kernel directory.
```
.
├── c.h
├── entry.s
├── lib
│   └── console
│       ├── console.zig
│       └── fonts
│           └── font8x16.zig
├── limine
│   └── limine.h
├── linker.ld
└── main.zig
```
I encountered some quirks that had me rectify previous decisions.
Let's see what those were.

### kernel/main.zig

We will be having a dedicated printing module.

Line: 1-3
```
const c = @import("c");
const console = @import("lib/console/console.zig");
export var limine_base_revision: [3]u64 align(8) linksection(".limine_requests") = .{
```

We import our dedicated printing module called `console`.

Line: 15-23
```zig
export var limine_requests_start_end: [2]u64 align(8) linksection(".limine_requests_end") = .{ 0xadc0e0531bb10d03, 0x9572709f31764c62 };

fn hcf() noreturn {
    while (true) {
        asm volatile ("hlt");
    }
}

export fn kmain() callconv(.c) noreturn {
```

Then we removed the temporary printing functions we had.

Line: 23-51
```zig
export fn kmain() callconv(.c) noreturn {
    const base_rev = @as(*const volatile u64, &limine_base_revision[2]).*;
    if (base_rev != 0) {
        hcf();
    }

    const response = @as(*const volatile @TypeOf(framebuffer_request.response), &framebuffer_request.response).*;

    if (response == null) {
        hcf();
    }

    const fb_response = response.*;

    if (fb_response.framebuffer_count == 0) {
        hcf();
    }

    for (0..fb_response.framebuffer_count) |i| {
        const framebuffer: *c.limine_framebuffer = fb_response.framebuffers[i];

        if ((framebuffer.memory_model != 1) or (framebuffer.bpp != 32)) {
            hcf();
        }
        console.init(framebuffer, 0x00FFF0);
        console.print("{s}", .{"[ MORGAN ]: Good Boy!"});
    }
    hcf();
}
```
Here we first initialize the console by passing it the framebuffer and the color of our text, then use console module print function to print on screen.

### kernel/lib/console/console.zig

In this module we store the code for printing stuff.

Line: 1-10
```zig
const c = @import("c");
const std = @import("std");

const font = @import("fonts/font8x16.zig");
var cursor_x: usize = 0;
var cursor_y: usize = 0;
var g_color: u32 = 0xffffff;
var g_framebuffer: *c.limine_framebuffer = undefined;
fn checkAndScroll() void {
    return;
}
```
First we import the std as well as limine.h so we have necessary types and zig infra going forward.

`fonts/font8x16.zig` stores the font8x16, we import that.

Download it here 

`curl -O https://gist.githubusercontent.com/mysteriousheroinexxx/86667daf4b38939bc93af81f06bda93f/raw/4af526f98ead6bda8a3a53acd78594131c4b7080/font8x16.zig`

`cursor_x` and `cursor_y` represent the global position of the cursor where x is the horizontal position and y is the vertical position.

`g_color` is the default color of text.
`g_framebuffer` is the global framebuffer, helpful for passing around framebuffer.

We haven't implemented `checkAndScroll()` yet, give it a try.

Line: 13-26

```zig
fn drawChar(fb: *c.limine_framebuffer, x: usize, y: usize, char: u8, fg: u32) void {
    const glyph = font.font8x16[char];
    const address = fb.address orelse unreachable;
    const fb_ptr: [*]volatile u32 = @ptrCast(@alignCast(address));

    for (0..16) |row| {
        const bits = glyph[row];
        for (0..8) |col| {
            if ((bits & (@as(u8, 0x80) >> @intCast(col))) != 0) {
                fb_ptr[(y + row) * (fb.pitch / 4) + (x + col)] = fg;
            }
        }
    }
}
```

`drawChar` function is to draw a character.

`fb` is the framebuffer, `x` is the horizontal coordinate to draw on, `y` is vertical coordinate to draw on, `char` is the char to draw and `fg` is the color of the text.

It fetches the character data from font module, then gets the current address where printing is to happen cast it back to a volatile array pointer.


The font is called 16x8 is cause it's height is 16 pixel and width is 8 pixel.
The font is represented in a matrix where the the character is ASCII value represents the font data position in the matrix row.

Hence `const glyph = font.font8x16[char];` fetches the data of that char. Now we first iterate over the 16 rows of the font. 

We fetch the data of the first row of the font `const bits = glyph[row];`, now this bits data is of 8 bits where set bits shows pixel to be colored and unset ones are to be left.

We loop from 0 to 8 so we can cover all the 8 bits.
To detect if the bit is set of not we use this condition

`(bits & (@as(u8, 0x80) >> @intCast(col))) != 0`

0x80 in binary is 10000000, we cast it as u8 so 8 bits size, then we shift it by the current position in bits we are and then AND with the bits, if it's not zero then the current bit is set and we color it. using this
`fb_ptr[(y + row) * (fb.pitch / 4) + (x + col)] = fg;`

Here we are treating the 2D framebuffer as 1D. We add the row to progress column wise and then multiply it by the numbers of pixel in one row to go to that row and then add the total offset to get the current pixel coordinate and color it with fg.

This is confusing isn't it. I will try to write it better but just think this through slightly more.

An example which will help you is this

```zig
    .{
        0x00,
        0x00,
        0x10,
        0x38,
        0x6C,
        0xC6,
        0xC6,
        0xFE,
        0xC6,
        0xC6,
        0xC6,
        0xC6,
        0x00,
        0x00,
        0x00,
        0x00,
    }, //0x41, 'A'
```
This is A, when char `A` is passed to the font8x16 matrix this is the value of variable `glyph`. It's composed of 16 hexadecimal value which are the rows of the font and each hexadecimal value is of 8 bits which are the columns. Hopefully now it makes much more sense. Ask if still confusing.

Line:28-40
```zig
pub fn printChar(fb: *c.limine_framebuffer, char: u8, fg: u32) void {
    switch (char) {
        '\n' => {
            cursor_x = 0;
            cursor_y += 16;
            checkAndScroll();
        },
        else => {
            drawChar(fb, cursor_x, cursor_y, char, fg);
            cursor_x += 8;
        },
    }
}
```
printChar calls drawChar to print char and adjust the cursor position. For `\n` it jumps to newline.

Line: 42-51
```zig
pub fn printString(str: []const u8) void {
    for (str) |char| {
        printChar(g_framebuffer, char, g_color);
    }
}

pub fn init(fb: *c.limine_framebuffer, color: u32) void {
    g_framebuffer = fb;
    g_color = color;
}
```

`printString` takes string, iterate over it and calls printChar on each character.

`init` initializes the color and the framebuffer.

Line:53-89
```zig
fn drain(
    w: *std.Io.Writer,
    data: []const []const u8,
    splat: usize,
) std.Io.Writer.Error!usize {
    if (data.len == 0) return error.WriteFailed;

    var consumed: usize = 0;

    const buffered = w.buffered();

    if (buffered.len != 0) {
        printString(buffered);
        w.end = 0;
    }

    for (data[0 .. data.len - 1]) |bytes| {
        printString(bytes);
        consumed += bytes.len;
    }

    const pattern = data[data.len - 1];

    for (0..splat) |_| {
        printString(pattern);
    }

    consumed += pattern.len * splat;

    return consumed;
}

pub fn writer(buffer: []u8) std.Io.Writer {
    return .{ .buffer = buffer, .end = 0, .vtable = &.{
        .drain = drain,
    } };
}
```

So in zig write is buffered as in it's stored in the buff of writer interface and it then calls the drain function to print the value actually. What we are doing is we are implementing our custom drain and passing that to the writer interface so we can get benefit of zig native formatting.

so this is

```zig
fn drain(
    w: *std.Io.Writer,
    data: []const []const u8,
    splat: usize,
) std.Io.Writer.Error!usize {
```
is the interface contract specified by zig. Now `data` is the buffer where value is stored.
`splat` is the number of times the last slice was repeated. When string is stored in `data` it's slightly optimized and if the end part of the string repeats then rather than storing whole string we keep the number of times it got repeated.

Eg. `abccc` will be stored as `"ab" + "c"` & `splat=3`. This tokenization is implemented by zig itself.

Now, first we confirm that data len is not zero, next we initialize the consumed variable which keeps track of how much byte drained.

Then we get the length of buffer and see if it is not zero, if it is not zero that means it was not drained completely for previous string so we print it first and set `end` to 0, indicating that buffer is empty.

We iterate over data and print all the slices except last one, increase the count of consumed.

Then we get the last slice, print it as many times it's repeated(splat) and then increase the consumed value and return.

`writer` function makes a std.Io.Writer with assigning our drain as the implementation for drain and returns it.

<div class="important">
Here on my machine the local buffer which is initialized on stack for some reason started using `movaps` instruction which is a SIMD instruction which caused "illegal instruction" fault and crashed the kernel. We will handle it in this blog later.
</div>

Line:91-94

```zig
pub fn print(comptime fmt: []const u8, args: anytype) void {
    var w = writer(&.{});
    w.print(fmt, args) catch return;
}
```

Initialized the writer and passed args to the print.

## Problem that was being caused due to print.

```asm
(gdb) x/20i $rip-32
0xfffffffff8001808a <lib.console.console.print__func_120+10>:
    add    %cl,-0x77(%rax)
0xfffffffff8001808d <lib.console.console.print__func_120+13>:
    mov    $0xffffffffffffff68,%ebp
0xfffffffff80018092 <lib.console.console.print__func_120+18>:
    mov    $0xfffffffff800401e7,%rsi
0xfffffffff80018099 <lib.console.console.print__func_120+25>:
    mov    $0xb,%edx
0xfffffffff8001809e <lib.console.console.print__func_120+30>:
    call   0xfffffffff80018160 <lib.console.console.printString>
0xfffffffff800180a3 <lib.console.console.print__func_120+35>:
    mov    -0x98(%rbp),%rdi
=> 0xfffffffff800180aa <lib.console.console.print__func_120+42>:
    movaps 0x22a2f(%rip),%xmm0  # 0xfffffffff8003aae0
0xfffffffff800180b1 <lib.console.console.print__func_120+49>:
    movaps %xmm0,-0x20(%rbp)
0xfffffffff800180b5 <lib.console.console.print__func_120+53>:
    movaps %xmm0,-0x30(%rbp)
0xfffffffff800180b9 <lib.console.console.print__func_120+57>:
    movaps %xmm0,-0x40(%rbp)
0xfffffffff800180bd <lib.console.console.print__func_120+61>:
    movaps %xmm0,-0x50(%rbp)
0xfffffffff800180c1 <lib.console.console.print__func_120+65>:
    movaps %xmm0,-0x60(%rbp)
0xfffffffff800180c5 <lib.console.console.print__func_120+69>:
    movaps %xmm0,-0x70(%rbp)
```
As can be seen print was using movaps instruction which is a SIMD instruction and can't be used unless sse is enabled.

### build.zig

Things I did to enable sse.

Line: 6-15
```zig
    const target = b.resolveTargetQuery(.{
        .cpu_arch = .x86_64,
        .os_tag = .freestanding,
        .abi = .none,

        .cpu_features_sub = std.Target.x86.featureSet(&.{
            .avx,
            .avx2,
        }),
    });
```

I removed the explicit request for sse, it doesn't make any difference as compiler gives it by default.

Line:34-45

```zig
        } }),

        .use_llvm = true,
        .use_lld = true,
    });
    // zig fmt: on
    kernel.root_module.addAssemblyFile(b.path("kernel/entry.s"));
    kernel.setLinkerScript(b.path("kernel/linker.ld"));

    kernel.entry = .{ .symbol_name = "_start" };

    b.installArtifact(kernel);
```

To make our kernel support sse we needed to set some registers so for that the we add a assembly file entry.s.

entry point is reset back to `_start` it would be fine if you don't write this as it's default but I am being explicit.

### kernel/linker.ld

```ld

ENTRY(_start)

```
Set entry to _start in linker file.


### kernel/entry.s

```asm
.intel_syntax noprefix

.global _start

_start:
  cli

  mov rax, cr0
  btr rax, 0
  bts rax, 0
  mov cr0, rax

  mov rax, cr4
  btr rax, 9
  bts rax, 9
  btr rax, 10
  bts rax, 10
  mov cr4, rax
  
  and rsp, -16
  
  xor rbp, rbp

  call kmain

.hang:
  cli
  hlt
  jmp .hang

```

Set the syntax to be that of the one and true intel_syntax(no other syntax exist other than this anything else you see is fever dream).

<div class="warning">
Please don't look up the alternative syntax of asm, they are so horrible and bad like yuck who even thought of them. Writing using syntax other than intel makes her majesty displeased so be warned.
</div>

make _start symbol externally visible.

`cli` to clear interrupt flag before manipulating registers.

Now `cr0-cr4` are control register which determine the operating mode of the processor. Basically think of flags which enables various capabilities for the operating system.

Now we first set the `cr0 bit 0` which is a good thing to set as it enables segment level protection, and enables protected mode but well we are in long mode so those are not really necessary but well no harm done.

Now setting actual necessary bits.

`cr4` is necessary for enabling the extended capabilities of the CPU such as AVX and sse and sse2.

We set the bit 9 and bit 10 of the cr4. bit 9 enables the sse0/1/2/3/4 and bit 10 enables SIMD exceptions which we are not handling right now, but it's good to enable because we are enabling SIMD.

Now we align the stack pointer using `and rsp, -16` and sets the stack frame to be 0 by setting rbp to be zero.

Then we call kmain which is the entry point of our code.

Now well kmain shouldn't really return but well in case it returns we have the .hang block to go into infinite loop.

### How to run ?


build.sh
```bash
#!/bin/bash

zig build iso

qemu-system-x86_64 \
    -m 1G \
    -serial mon:stdio \
    -cdrom image.iso \
    -boot d \
    -action reboot=shutdown,shutdown=pause \
    -d int,cpu_reset,guest_errors \
    -D qemu.log \
    -gdb tcp::1234
```

## 0xff

Print whatever you want and see the magic as it gets printed on screen of your OS.

Thank you, may blessing of her majesty be with you.

---
<script src="https://giscus.app/client.js"
        data-repo="mysteriousheroinexxx/mysteriousheroinexxx.github.io"
        data-repo-id="R_kgDOVbbe0w"
        data-category="General"
        data-category-id="DIC_kwDOVbbe084DJ7X2"
        data-mapping="pathname"
        data-strict="0"
        data-reactions-enabled="1"
        data-emit-metadata="0"
        data-input-position="top"
        data-theme="cobalt"
        data-lang="en"
        crossorigin="anonymous"
        async>
</script>
