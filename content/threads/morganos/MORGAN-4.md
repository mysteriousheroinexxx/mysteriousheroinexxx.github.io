---
title: "MORGAN: morganOS: 4. GDT, IDT — the bread and butter."
heading: "MORGAN: morganOS: 4. GDT, IDT — the bread and butter."
date: 2026-12-24
---

## Foreword

Howdy, how is day going ladies and ladies with dick. Today we are gonna tackle the baby infra of any good OS, interrupts.

Let's pray to her majesty and begin.

<div class="wiki-img-center">
    <img src="https://files.catbox.moe/uaw0g0.jpg" height="300">
    <div class="caption"><b>Morgan</b> — The Fairy Queen blessing be with us.</div>
</div>

---

## _start

So, first of all what is the layout of the kernel directory.
```
.
├── arch
│   └── x86_64
│       ├── gdt.s
│       ├── gdt.zig
│       ├── idt.s
│       └── idt.zig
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

So nothing much interesting this time, everything had gone pretty smoothly.

### kernel/main.zig
As is the tradition we gonna first see what have happened in main.zig.

Line: 1-7
```zig
const c = @import("c");
const console = @import("console");
const gdt = @import("arch/x86_64/gdt.zig");
const idt = @import("arch/x86_64/idt.zig");
export var limine_base_revision: [3]u64 align(8) linksection(".limine_requests") = .{
    0xf9562b2d5c95a6c8, 0x6a7b384944536bdc, 6,
};
```
We import our gdt and idt modules which we will write.

Line: 49-59
```zig
        console.init(framebuffer, 0x00FFF0);
        console.print("{s}", .{"[ MORGAN ]: Good Boy! Framebuffer print works\n"});
    }
    gdt.initGDT();
    idt.initIDT();
    console.print("[ MORGAN ] Before int3.\n", .{});
    asm volatile ("int3");
    console.print("[ MORGAN ] After int3, job as usual.\n", .{});
    console.print("[ MORGAN ] Interrupt system working.\n", .{});
    hcf();
}
```
The taste of what we will achieve today, we initialize our GDT and IDT and manually trigger a interrupt. If we are able to recover from that then things are going fine.

### kernel/arch/x86_64/gdt.zig

#### GDT

I would highly recommend you to check out this page to get that sweet sweet theory down — [page](!https://wiki.osdev.org/Global_Descriptor_Table)

In case you didn't here is some rundown.

In the pre-historic era, memory protection and addressing memory bigger than the address bus as any right of addressing(get the pun and laugh) people came up with a clever trick of dividing memory in segments, now to keep track of stuff putted in each segment we needed a table which kept track of all the program incase anyone is being naughty.

> Nah, I can't write like souls.

Starting over.

Due to some constraints such as addressing a memory larger than the capacity of address bus, we divided memory into multiple segments. This thing is called segmentation. It was introduced with 8086 processor. Segmentation also came with added benefit of better security, better multiprocessing and other neat stuff.

The memory was divided into code segment, data segment, stack segment and extra segment. In cpu they are kept track by the registers cs, ds, ss and es. 

You also have 2 general purpose segment registers FS and GS in x86_64.

Now, in x86_64 the idea of processes isolation and access like that is work of paging(we will do it in some other blog).

What this mean is in x86_64 the whole memory is treated as linear address for cs,ds,ss and es. It's still base and offset for fs and gs.

Now to keep track of where CS starts or DS starts we need a table which keeps track of those segments.That table is known as GDT -- global descriptor table and each entry is called segment descriptor because they describes those segments.


<div class="wiki-img-center ">
    <img src="assets/memorySegments.png" height="300">
    <div class="caption"><b>Memory Segments</b> — The way it used to be.</div>
</div>

While segmentation is not used to enforce isolation and other stuff it's still used to keep track of privilege level.

so we gotta have gdt.

<div class="wiki-img-center wiki-img-wide">
    <img src="assets/SD.png" height="300">
    <div class="caption"><b>Segment descriptor</b> — The entry of a GDT.</div>
</div>

Now coming back to code.

Line: 1-16

```zig
const std = @import("std");

const SegmentDescriptor = packed struct(u64) {
    limit_low: u16 = 0xFFFF,
    base_low: u16 = 0,
    base_mid: u8 = 0,
    access_byte: u8,
    limit_high: u4 = 0xF,
    flags: u4,
    base_high: u8 = 0,
};

const Gdtr = packed struct(u80) {
    size: u16,
    offset: u64,
};
```
We import `std`, and make a struct which represents segment descriptor, a struct `Gdtr` which represents GDTR.

<div class="wiki-img-center">
    <img src="assets/gdtr.png" height="300">
    <div class="caption"><b>GDTR</b> — GDTR.</div>
</div>

Now what is GDTR ? GDTR is a register which holds the address to the GDT. It's divided into two parts.
The Linear base part stores the base address and limit part table's size in bytes minus 1.

There can't be zero GDT entry as limit = 0 means that the given address is a GDT entry.
Since limit is a 16 bit value there can be 8,192 GDT entries.

Line: 18-23
```zig
// Need null, 2 kernel, 2 user and 2 TSS. 7 descriptors
var GDT: [7]SegmentDescriptor = undefined;

extern fn gdt_flush(gdtr: *const Gdtr) callconv(.c) void;
extern fn reload_segment() callconv(.c) void;
extern fn tss_flush() callconv(.c) void;
```

Now the first GDT entry is to be null. For us first 2 GDT entry are CS and DS of kernel and other 2 GDT are CS and DS of userland which will come much much later.

and three extern functions which we will define in asm.

Line: 25-40

```zig
pub fn initGDT() void {
    const gdtr = Gdtr{
        .size = @sizeOf(@TypeOf(GDT)) - 1,
        .offset = @intFromPtr(&GDT),
    };
    setGDTEntry(0, 0, 0, 0, 0); // Null descriptor
    setGDTEntry(1, 0x9A, 0xA, 0, 0); // Kernel descriptor
    setGDTEntry(2, 0x92, 0xC, 0, 0); // Kernel descriptor
    setGDTEntry(3, 0xF2, 0xC, 0, 0); // User descriptor
    setGDTEntry(4, 0xFA, 0xA, 0, 0); // User descriptor

    gdt_flush(&gdtr);
    reload_segment();
    setTSSEntry(5);
    tss_flush();
}
```
We make gdtr, set the gdt entries, load the variable gdtr in gdtr register using gdt_flush. Reload the segments so the segment registers refer to new gdtr. 

Call the tss setup function, load the tss using tss_flush and that is it.

```zig
fn setGDTEntry(index: u8, access_bytes: u8, flags: u4, base: u64, limit: u64) void {
```

An example of how this works

```zig
setGDTEntry(1, 0x9A, 0xA, 0, 0); // Kernel CS descriptor
```
This describes the code segment of the kernel
It's index is 1 in gdt, 

<div class="wiki-img-left">
    <img src="assets/accessBytesForKernelCS.png" height="300">
    <div class="caption"><b>Access bytes</b> — :0x9A.</div>
</div>
<div class="clear"></div>
Flag bits: 0xA
<div class="clear"></div>
<div class="wiki-img-left">
    <img src="assets/flagBytesForKernelCS.png" height="300">
    <div class="caption"><b>Flag bits</b> — : 0xA.</div>
</div>

<div class="clear"></div>

Since base and offset doesn't matter for segment registers we just set them to 0.

And similarly all other GDT entry are setted.

Line: 42-50

```zig
fn setGDTEntry(index: u8, access_bytes: u8, flags: u4, base: u64, limit: u64) void {
    GDT[index].access_byte = access_bytes;
    GDT[index].flags = flags;
    GDT[index].limit_low = @truncate(limit);
    GDT[index].limit_high = @truncate(limit >> 16);
    GDT[index].base_low = @truncate(base);
    GDT[index].base_mid = @truncate(base >> 16);
    GDT[index].base_high = @truncate(base >> 24);
}
```

Our GDT function, which is pretty boring, it just fills the struct of that index.

#### TSS


<div class="wiki-img-right wiki-img-wide">
    <img src="assets/tss.png">
    <div class="caption"><b>TSS</b> — : 64 bits.</div>
</div>

The Task State Segment (TSS) was made for hardware task switching, but long mode doesn't have that. Instead, it stores pointers to stacks. RSP0 is the kernel stack the CPU switches to when an interrupt arrives from user mode, and IST1 to IST7 are extra stacks for specific interrupts, such as a double fault. It can also hold an I/O permission bitmap, which we are not using.

<div class="clear"></div>

Line: 52-60
```
const Tss = extern struct {
    reserved0: u32 = 0,
    rsp: [3]u64 align(4) = @splat(0),
    reserved1: u64 align(4) = 0,
    ist: [7]u64 align(4) = @splat(0),
    reserved2: u64 align(4) = 0,
    reserved3: u16 = 0,
    iopb: u16 = 104,
};
```
and this is our TSS.

Line: 62-65

```zig
var tss_entry: Tss = .{};

var kernel_stack: [16384]u8 align(16) = undefined;
var double_fault_stack: [4096]u8 align(16) = undefined;
```

We initialise our tss and make two stacks, a kernel stack and a double fault stack.

Line: 67-74

```zig
fn setTSSEntry(idx: u8) void {
    const base: u64 = @intFromPtr(&tss_entry);
    const limit: u64 = @sizeOf(@TypeOf(tss_entry)) - 1;
    setGDTEntry(idx, 0x89, 0x0, base, limit);
    GDT[idx + 1] = @bitCast(base >> 32);
    tss_entry.rsp[0] = @intFromPtr(&kernel_stack) + kernel_stack.len;
    tss_entry.ist[0] = @intFromPtr(&double_fault_stack) + double_fault_stack.len;
}
```
This is where the TSS gets hooked into the GDT. In long mode the TSS descriptor is 16 bytes, twice the normal size, because it has to hold a full 64-bit address. So it takes two slots: entry 5 gets the usual fields with access byte 0x89 (present, ring 0, available 64-bit TSS), and entry 6 holds the upper 32 bits of the base.

Then we fill in the stacks. rsp[0] is the stack the CPU switches to when an interrupt arrives from ring 3, and ist[0] (IST1 to the CPU) is the one reserved for double faults, so we still have a good stack even if the kernel's own is broken. Stacks grow downwards, so both point to the end of their arrays.

### kernel/arch/x86_64/gdt.s

```nasm
.intel_syntax noprefix

.global gdt_flush

.global reload_segment

.global tss_flush

gdt_flush:
  cli
  lgdt [rdi]
  ret

reload_segment:
  push 0x08
  lea rax, [rip + .reload_cs]
  push rax
  retfq

.reload_cs:
  mov ax, 0x10
  mov ds, ax
  mov ss, ax
  mov es, ax
  mov fs, ax
  mov gs, ax
  ret

tss_flush:
  mov ax, 0x28
  ltr ax
  ret
```

We make `gdt_flush`, `reload_segment` and `tss_flush` visible.

gdt_flush uses lgdt to load the gdtr we made.

Since segments are still using previous gdtr we reload it.

MOV cs, <whatever> is illegal as cs modifies how the next instruction is interpreted.

The only way to refresh the CS is to do far jump or far return.

here we are using retfq, far return. what it does is, it pops rip then it pops cs. and that is how we reload the cs.

Now since RIP is set to address of `.reload_cs` here we just use mov ops to reset the ds, ss, es and fs, gs.

`tss_flush` then just uses ltr to load the 5th entry of gdt as tss.

AND YOUR GDT IS WORKING.

## We will now work on Interrupts.

### kernel/arch/x86_64/idt.zig
So IDT is interrupt descriptor table which contains the well interrupt descriptors. Interrupt descriptors contains the address of the Interrupt service routine which handles that interrupt.

Some theory

[X86_Interrupts](https://wiki.osdev.org/X86_Interrupts)

[IDT](https://wiki.osdev.org/Interrupt_Descriptor_Table)

Things are pretty similar with IDT.

The entries of IDT are called interrupt vectors, there can be 256 vectors, anything larger is ignored tho you can have smaller list.


<div class="wiki-img-center wiki-img-wide">
    <img src="assets/ID.png">
    <div class="caption"><b>Interrupt descriptor</b> — Interrupt descriptor.</div>
</div>

There can be two types of gate in interrupt descriptor, interrupt gate or trap gate. Interrupt gate clears the IF(interrupt flag) from rflags. trap gate type interrupts doesn't.

All the vectors below 32 are reserved for hardware exception. Anything above that can be mapped by us.

Now code.


Line: 1-12
```zig
const std = @import("std");
const console = @import("console");
const InterruptDescriptor = packed struct(u128) {
    isr_low: u16 = 0,
    kernel_cs: u16 = 0,
    ist: u3 = 0,
    reserved1: u5 = 0,
    type_attributes: u8 = 0,
    isr_mid: u16 = 0,
    isr_high: u32 = 0,
    reserved2: u32 = 0,
};
```
We import console and std. Define the ID.

Line: 14-27
```zig
const max_idt_desc = 256;

const Idtr = packed struct(u80) {
    size: u16,
    offset: u64,
};

var vectors: [max_idt_desc]bool = @splat(false);

var IDT: [max_idt_desc]InterruptDescriptor = @splat(.{});

extern const isr_stub_table: [32]u64;

extern fn flush_idt(idtr: *const Idtr) callconv(.c) void;
```
.


Define a const of maximum idt desc. Define `Idtr`, idtr is like gdtr. 

<div class="wiki-img-center ">
    <img src="assets/IDTR.png">
    <div class="caption"><b>IDTR</b> — : IDTR image.</div>
</div>

Same base address and size limit.

A boolean array that records which vectors have a handler installed in the IDT.

IDT is the table.

isr_stub_table is a table containing the address of the interrupt service.

Line: 29-41
```zig
pub fn initIDT() void {
    const idtr = Idtr{
        .size = @sizeOf(@TypeOf(IDT)) - 1,
        .offset = @intFromPtr(&IDT),
    };

    for (0..32) |i| {
        setIDTDescriptors(i, &IDT[i], (isr_stub_table[i]), 0x8E);
        vectors[i] = true;
    }

    flush_idt(&idtr);
}
```

We make idtr, for the 32 vectors we set those IDT up. We using `flush_idt` to load the address of idt in idtr.

Line: 43-56
```zig
fn setIDTDescriptors(vector: usize, id: *InterruptDescriptor, isr: u64, flags: u8) void {
    id.isr_low = @truncate(isr);
    id.kernel_cs = 0x08;
    if (vector == 8) {
        id.ist = 1; // double fault is catched
    } else {
        id.ist = 0;
    }
    id.type_attributes = flags;
    id.isr_mid = @truncate(isr >> 16);
    id.isr_high = @truncate(isr >> 32);
    id.reserved1 = 0;
    id.reserved2 = 0;
}
```
Takes the vector, and ID and the address of that isr as well as flags. We set the flags to be 0x8E that means present bit and gate type to be interrupt. and ring 0 ofc.

We set the ISR of ID. Vector 8 is handled differently because it's a double fault and remember we setted up the double fault stack in TSS. ist = 0 means we are not using it. ist = 1 means we are using the ist1.

### // kernel/arch/x86_64/idt.s

Now we will do some parts in asm and then come back to this file. without that context it's all gibberish.

Line: 1-9
```nasm
global flush_idt

extern exception_handler

flush_idt:
  cli
  lidt [rdi]
  ret

```
We make flush_idt global and using lidt to load the idt lidt struct we made.

Line: 11-22
```nasm
%macro isr_err_stub 1
isr_stub_%+%1:
  push %1
  jmp common_stub
%endmacro

%macro isr_no_err_stub 1
isr_stub_%+%1:
  push 0
  push %1
  jmp common_stub
%endmacro
```
.

Ok so there are two types of exception that CPU can generate one which have error number and those which don't have those.

Now we don't have to repeat things to handle both type so what we do is define a macro which adjust stack and load 0 for error number for no error exceptions.

and then we jump to the common_stub which is a common handler. Otherwise we would have needed "no_error_stub" and "error_stub" which would have been a pain.

Line: 25-63
```zig
common_stub:
  push r15
  push r14
  push r13
  push r12
  push r11
  push r10
  push r9
  push r8
  push rbp
  push rdi
  push rsi
  push rdx
  push rcx
  push rbx
  push rax
  
  mov rdi, rsp

  call exception_handler

  pop rax
  pop rbx
  pop rcx
  pop rdx
  pop rsi
  pop rdi
  pop rbp
  pop r8
  pop r9
  pop r10
  pop r11
  pop r12
  pop r13
  pop r14
  pop r15
  
  add rsp, 16
  iretq
```

Pretty simple block, we just push all our registers onto the stack, put the address of rsp in rdi and then call our exception_handler. After exception_handler returns we pop back all the registers so state is restored, align the stack and then return using iretq.

<div class="important">
After exception handling we need to return using iretq.
</div>


Line: 65-96

```zig
isr_no_err_stub 0
isr_no_err_stub 1
isr_no_err_stub 2
isr_no_err_stub 3
isr_no_err_stub 4
isr_no_err_stub 5
isr_no_err_stub 6
isr_no_err_stub 7
isr_err_stub    8
isr_no_err_stub 9
isr_err_stub    10
isr_err_stub    11
isr_err_stub    12
isr_err_stub    13
isr_err_stub    14
isr_no_err_stub 15
isr_no_err_stub 16
isr_err_stub    17
isr_no_err_stub 18
isr_no_err_stub 19
isr_no_err_stub 20
isr_err_stub    21
isr_no_err_stub 22
isr_no_err_stub 23
isr_no_err_stub 24
isr_no_err_stub 25
isr_no_err_stub 26
isr_no_err_stub 27
isr_no_err_stub 28
isr_err_stub    29
isr_err_stub    30
isr_no_err_stub 31
```

All the isr listed. Copy paste it as it is, as i did.

Line: 98-104

```zig
global isr_stub_table
isr_stub_table:
%assign i 0
%rep 32
  dq isr_stub_%+i
%assign i i+1
%endrep
```

Now this is the isr array. It iterates until 32 and then store that isr_stub_<x> address. dq is quadword which is enough space to store the address.

### kernel/arch/x86_64/idt.zig
Coming back to idt.zig

Line: 58-81

```zig
const Registers = packed struct(u1408) {
    rax: u64,
    rbx: u64,
    rcx: u64,
    rdx: u64,
    rsi: u64,
    rdi: u64,
    rbp: u64,
    r8: u64,
    r9: u64,
    r10: u64,
    r11: u64,
    r12: u64,
    r13: u64,
    r14: u64,
    r15: u64,
    exception_no: u64,
    error_no: u64,
    rip: u64,
    cs: u64,
    rflags: u64,
    rsp: u64,
    ss: u64,
};
```
This is the struct which will represent the state of stack before the exception handler is called.

Other than what we pushed, cpu pushed RIP, CS, RFLAGS, RSP and SS on their own which we also read.

Line:83-117

```zig
// zig fmt: off
const errorTable = [_][]const u8{
    "Divide Error",
    "Debug",
    "Non-Maskable Interrupt",
    "Breakpoint",
    "Overflow",
    "BOUND Range Exceeded",
    "Invalid Opcode",
    "Device Not Available",
    "Double Fault",
    "Coprocessor Segment Overrun",
    "Invalid TSS",
    "Segment Not Present",
    "Stack-Segment Fault",
    "General Protection",
    "Page Fault",
    "Reserved",
    "x87 Floating-Point Exception",
    "Alignment Check",
    "Machine Check",
    "SIMD Floating-Point Exception",
    "Virtualization Exception",
    "Control Protection Exception",
    "Reserved",
    "Reserved",
    "Reserved",
    "Reserved",
    "Reserved",
    "Reserved",
    "Hypervisor Injection Exception",
    "VMM Communication Exception (AMD SEV-ES)",
    "Security Exception (AMD SVM)",
    "Reserved"
};
```

Just an array of string where index corresponds to vector and the string corresponds to the exception that vector mean.

Line: 119-129

```zig
// zig fmt: on
export fn exception_handler(regis: *Registers) callconv(.c) void {
    if (regis.exception_no < 32) {
        console.print("KERNEL PANIC: {s}\n", .{errorTable[regis.exception_no]});
        inline for (comptime std.meta.fieldNames(Registers)) |name| {
            console.print("{s} = {x}\n", .{ name, @field(regis, name) });
        }
    } else {
        interrupt_handler(regis);
    }
}
```

This is our exception handler. It checks if the exception_no is less than 32 if so then, it prints the whole stack trace. otherwise hands off to interrupt handler.

Line: 131-139
```zig
fn interrupt_handler(regis: *Registers) void {
    _ = regis;
    //TODO(MHXXX): Handle common interrupt like keyboard and timer
    asm volatile (
        \\.intel_syntax noprefix
        \\cli
        \\hlt
    );
}
```
This would be our interrupt handler. It's a todo for now which we will do when we parse ACIP and have executables ready.

### build.zig

```zig
const std = @import("std");

pub fn build(b: *std.Build) void {
    const optimize = b.standardOptimizeOption(.{});

    const target = b.resolveTargetQuery(.{
        .cpu_arch = .x86_64,
        .os_tag = .freestanding,
        .abi = .none,

        .cpu_features_sub = std.Target.x86.featureSet(&.{
            .avx,
            .avx2,
        }),
    });

    const translate = b.addTranslateC(.{
        .root_source_file = b.path("kernel/c.h"),
        .target = target,
        .optimize = optimize,
        .link_libc = false,
    });

    const c_module = translate.createModule();

    const run_nasm = b.addSystemCommand(&.{
        "nasm",
        "-f",
        "elf64",
    });
    run_nasm.addArg("-o");
    const idt_obj_file = run_nasm.addOutputFileArg2("kernel/arch/x86_64/idt.o", .{});

    run_nasm.addFileArg(b.path("kernel/arch/x86_64/idt.s"));

    const console = b.createModule(.{ .root_source_file = b.path("kernel/lib/console/console.zig"), .target = target, .optimize = optimize, .code_model = .kernel, .red_zone = false, .imports = &.{
        .{ .name = "c", .module = c_module },
    } });

    // zig fmt: off
    const idt = b.createModule(.{
        .root_source_file = b.path("kernel/arch/x86_64/idt.zig"),
        .target = target, 
        .optimize = optimize, 
        .code_model = .kernel, 
        .red_zone = false,
        .imports = &.{
            .{.name = "console", .module = console},
        }
    });

    const main_module = b.createModule(.{
        .root_source_file = b.path("kernel/main.zig"),
        .target = target, 
        .optimize = optimize, 
        .code_model = .kernel, 
        .red_zone = false,
        .imports = &.{
            .{ .name = "c", .module = c_module },
            .{ .name = "idt", .module = idt },
            .{ .name = "console", .module = console},
        },

    });

    const kernel = b.addExecutable(.{
        .name = "morgan.elf",
        .root_module = main_module,
        .use_llvm = true,
        .use_lld = true,
    });
    main_module.addObjectFile(idt_obj_file);
    // zig fmt: on
    kernel.root_module.addAssemblyFile(b.path("kernel/entry.s"));
    kernel.root_module.addAssemblyFile(b.path("kernel/arch/x86_64/gdt.s"));
    kernel.setLinkerScript(b.path("kernel/linker.ld"));

    kernel.entry = .{ .symbol_name = "_start" };

    b.installArtifact(kernel);

    const make_iso = b.addSystemCommand(&.{
        "sh",
        "scripts/make_iso.sh",
    });

    make_iso.step.dependOn(b.getInstallStep());

    const iso_step = b.step("iso", "Build bootable ISO");
    iso_step.dependOn(&make_iso.step);
}
```

Our build.zig, I seperated some parts into modules and we are using nasm to first make our idt.s into an object file then link it and then we make the executable.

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

## How to verify things are working ?

Run the kernel in qemu using this command;
```bash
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

Open another terminal and run GDB.

```
gdb zig-out/bin/morgan.elf
```
Inside the GDB run

```
target remote :1234

info registers cs ds es ss

monitor info registers
```

<div class="wiki-img-center">
    <img src="assets/gdtTest.png" height="300">
    <div class="caption"><b>Registers</b> — Registers verifying that gdt worked.</div>
</div>

As can be seen that Register values are that what we loaded them to be.

Regarding verification of interrupt, when you would have ran the kernel you would have seen the result yourself.

<div class="wiki-img-center">
    <img src="assets/interruptTest.png" height="300">
    <div class="caption"><b>Qemu</b> — Showing morganOS dumping stack after an breakpoint exception was raised.</div>
</div>

## 0xff

Enjoy the feeling of working out such complicated system.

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
